import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { createActivityEntry } from '@/lib/event-activity';
import type { EventItem, EventPayment } from '@/types';

/**
 * DELETE /api/events/[id]/items/[itemId]/payments/[paymentId]
 * Remove a payment from an item
 *
 * If the payment was funded from a project, this will also:
 * - Remove the corresponding project transaction
 * - Restore the amount to the project balance
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string; paymentId: string }> }
) {
  const auth = await withAuth(request);
  if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const { id, itemId, paymentId } = await params;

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
  const paymentIndex = (item.payments || []).findIndex((p: EventPayment) => p.id === paymentId);

  if (paymentIndex === -1) {
    return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  }

  // Get payment details before removing
  const deletedPayment = item.payments[paymentIndex] as EventPayment & {
    fundedFromProject?: boolean;
    projectTransactionId?: string;
  };

  // If payment was funded from project, reverse the transaction
  if (deletedPayment.fundedFromProject && deletedPayment.projectTransactionId && eventData.linkedProjectId) {
    const projectRef = db.collection(`users/${userId}/projects`).doc(eventData.linkedProjectId);
    const projectDoc = await projectRef.get();

    if (projectDoc.exists) {
      const projectData = projectDoc.data()!;
      const transactions = projectData.transactions || [];

      // Remove the matching transaction
      const txnIndex = transactions.findIndex(
        (t: { id: string }) => t.id === deletedPayment.projectTransactionId
      );

      if (txnIndex !== -1) {
        transactions.splice(txnIndex, 1);

        // Restore balance and update transactions
        await projectRef.update({
          transactions,
          currentAmount: FieldValue.increment(deletedPayment.amount),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }
  }

  // Remove payment from event item
  item.payments.splice(paymentIndex, 1);

  // Update item status based on remaining payments
  const subtotal = item.unitPrice * item.quantity;
  const remainingPaid = item.payments.reduce((sum: number, p: EventPayment) => sum + p.amount, 0);

  if (remainingPaid >= subtotal) {
    item.status = 'paid';
  } else if (remainingPaid > 0) {
    item.status = 'partial';
  } else {
    // Revert to quoted or confirmed based on previous state
    item.status = 'quoted';
  }

  item.updatedAt = new Date();

  const activity = createActivityEntry({
    type: 'payment_deleted',
    actorId: userId,
    targetId: itemId,
    targetName: item.name,
    details: { amount: deletedPayment.amount, paymentId, refundedToProject: deletedPayment.fundedFromProject || false },
  });

  await docRef.update({
    items,
    activities: FieldValue.arrayUnion(activity),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return NextResponse.json({ success: true, refundedToProject: deletedPayment.fundedFromProject });
}
