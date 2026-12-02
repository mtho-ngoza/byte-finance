import { NextRequest, NextResponse } from 'next/server';
import { findEventByShareToken } from '@/lib/share-auth';
import { getAdminDb } from '@/lib/firebase-admin';

/**
 * GET /api/share/projects/via-event/[token]
 * Get a project linked to a shared event (read-only, no auth required)
 * Access is granted via the event's share token
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  // Find the event by share token
  const result = await findEventByShareToken(token);

  if (!result) {
    return NextResponse.json({ error: 'Event not found or share link expired' }, { status: 404 });
  }

  const { userId, eventData } = result;
  const linkedProjectId = eventData.linkedProjectId;

  if (!linkedProjectId) {
    return NextResponse.json({ error: 'No project linked to this event' }, { status: 404 });
  }

  // Fetch the linked project
  const db = getAdminDb();
  const projectDoc = await db.collection(`users/${userId}/projects`).doc(linkedProjectId).get();

  if (!projectDoc.exists) {
    return NextResponse.json({ error: 'Linked project not found' }, { status: 404 });
  }

  const projectData = projectDoc.data()!;
  const transactions = projectData.transactions || [];
  const showContributorNames = projectData.shareSettings?.showContributorNames === true;

  // Calculate totals
  const totalContributions = transactions
    .filter((t: { type: string }) => t.type === 'contribution')
    .reduce((sum: number, t: { amount: number }) => sum + t.amount, 0);

  const totalEventPayments = transactions
    .filter((t: { type: string }) => t.type === 'event_payment')
    .reduce((sum: number, t: { amount: number }) => sum + t.amount, 0);

  const totalPayments = transactions
    .filter((t: { type: string }) => t.type === 'payment')
    .reduce((sum: number, t: { amount: number }) => sum + t.amount, 0);

  // Return project without sensitive fields
  return NextResponse.json(
    {
      id: projectDoc.id,
      name: projectData.name,
      description: projectData.description,
      targetAmount: projectData.targetAmount,
      currentAmount: projectData.currentAmount,
      status: projectData.status,
      deadline: projectData.deadline,
      // Transaction summary (not individual transactions for privacy)
      summary: {
        totalContributions,
        totalEventPayments,
        totalPayments,
        transactionCount: transactions.length,
        contributionCount: transactions.filter((t: { type: string }) => t.type === 'contribution').length,
      },
      // Only show contributions (not payments/withdrawals) for transparency
      contributions: transactions
        .filter((t: { type: string }) => t.type === 'contribution')
        .map((t: { id: string; amount: number; description?: string; contributorName?: string; date: unknown }) => ({
          id: t.id,
          amount: t.amount,
          description: t.description,
          // Only include contributor name if setting is enabled
          contributorName: showContributorNames ? t.contributorName : undefined,
          date: t.date,
        })),
      // Share settings for the UI to know what's configured
      showContributorNames,
      // Event context
      linkedEventName: eventData.name,
      // Flag to indicate this is a shared view
      isSharedView: true,
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
      },
    }
  );
}
