import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createActivityEntry } from '@/lib/event-activity';
import type { EventItem, EventPayment } from '@/types';

/**
 * POST /api/events/[id]/items/[itemId]/payments
 * Add a payment to an item
 *
 * If fundedFromProject is true and the event has a linkedProjectId,
 * this will also create a corresponding transaction on the project.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  const auth = await withAuth(request);
  if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const { id, itemId } = await params;
  const body = await request.json();

  // Validate required fields
  if (typeof body.amount !== 'number' || body.amount <= 0) {
    return NextResponse.json({ error: 'Valid payment amount is required' }, { status: 400 });
  }

  const db = getAdminDb();
  const docRef = db.collection(`users/${userId}/events`).doc(id);
  const doc = await docRef.get();

  if (!doc.exists) {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  }

  const eventData = doc.data()!;
  const items = eventData.items || [];
  const itemIndex = items.findIndex((i: EventItem) => i.id === itemId);

  if (itemIndex === -1) {
    return NextResponse.json({ error: 'Item not found' }, { status: 404 });
  }

  const item = items[itemIndex];
  const subtotal = item.unitPrice * item.quantity;
  const currentPaid = (item.payments || []).reduce((sum: number, p: EventPayment) => sum + p.amount, 0);
  const remaining = subtotal - currentPaid;

  // Validate payment doesn't exceed remaining
  if (body.amount > remaining) {
    return NextResponse.json(
      { error: `Payment exceeds remaining amount (${remaining} cents)` },
      { status: 400 }
    );
  }

  // Generate payment ID
  const paymentId = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const paymentDate = body.date ? new Date(body.date) : new Date();

  // Handle project funding sync
  let projectTransactionId: string | null = null;
  const fundedFromProject = body.fundedFromProject === true;
  const linkedProjectId = eventData.linkedProjectId;

  if (fundedFromProject && linkedProjectId) {
    // Check if project exists and has sufficient funds
    const projectRef = db.collection(`users/${userId}/projects`).doc(linkedProjectId);
    const projectDoc = await projectRef.get();

    if (!projectDoc.exists) {
      return NextResponse.json(
        { error: 'Linked project not found' },
        { status: 400 }
      );
    }

    const projectData = projectDoc.data()!;
    if (projectData.currentAmount < body.amount) {
      return NextResponse.json(
        { error: `Insufficient project funds. Available: R${(projectData.currentAmount / 100).toFixed(2)}` },
        { status: 400 }
      );
    }

    // Create project transaction
    projectTransactionId = `txn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const projectTransaction = {
      id: projectTransactionId,
      type: 'event_payment',
      amount: body.amount,
      description: `${eventData.name}: ${item.name}`,
      date: Timestamp.fromDate(paymentDate),
      eventId: id,
      eventPaymentId: paymentId,
      eventItemName: item.name,
      receiptId: body.receiptId || null,
    };

    // Update project: add transaction and decrement balance
    const projectTransactions = projectData.transactions || [];
    projectTransactions.push(projectTransaction);

    await projectRef.update({
      transactions: projectTransactions,
      currentAmount: FieldValue.increment(-body.amount),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  const newPayment: Record<string, unknown> = {
    id: paymentId,
    amount: body.amount,
    date: paymentDate,
    note: body.note?.trim() || null,
    receiptId: body.receiptId || null,
    fundedFromProject: fundedFromProject && linkedProjectId ? true : null,
    projectTransactionId: projectTransactionId,
  };

  // Add payment to item
  if (!item.payments) {
    item.payments = [];
  }
  item.payments.push(newPayment);

  // Update item status based on payments
  const newTotal = currentPaid + body.amount;
  if (newTotal >= subtotal) {
    item.status = 'paid';
  } else if (newTotal > 0) {
    item.status = 'partial';
  }

  item.updatedAt = new Date();

  const activity = createActivityEntry({
    type: 'payment_added',
    actorId: userId,
    targetId: itemId,
    targetName: item.name,
    details: { amount: body.amount, paymentId, fundedFromProject: !!(fundedFromProject && linkedProjectId) },
  });

  await docRef.update({
    items,
    activities: FieldValue.arrayUnion(activity),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return NextResponse.json(newPayment, { status: 201 });
}
