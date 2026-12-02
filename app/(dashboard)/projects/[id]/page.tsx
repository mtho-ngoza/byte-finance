'use client';

import { use, useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AmountDisplay } from '@/components/shared/amount-display';
import { CurrencyInput } from '@/components/shared/currency-input';
import { DateInput } from '@/components/shared/date-input';
import { InlineReceiptCapture } from '@/components/shared/inline-receipt-capture';
import { useToast } from '@/components/shared/toast';
import { generateProjectPDF } from '@/lib/pdf-export';
import type { Project, Event, ProjectTransaction } from '@/types';
import type { Timestamp } from 'firebase/firestore';

interface ProjectDetailPageProps {
  params: Promise<{ id: string }>;
}

interface LinkedEvent {
  id: string;
  name: string;
  status: string;
  eventDate?: Timestamp;
  totalQuoted: number;
  totalPaid: number;
}

export default function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { id } = use(params);
  const router = useRouter();
  const { toast } = useToast();

  const [project, setProject] = useState<Project | null>(null);
  const [linkedEvents, setLinkedEvents] = useState<LinkedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddTransaction, setShowAddTransaction] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Partial<ProjectTransaction> & { id: string } | null>(null);
  const [showEditProject, setShowEditProject] = useState(false);

  // Filters
  const [filterType, setFilterType] = useState<string>('all');
  const [filterContributor, setFilterContributor] = useState<string>('all');

  useEffect(() => {
    fetchProject();
    fetchLinkedEvents();
  }, [id]);

  const fetchProject = async () => {
    try {
      const res = await fetch(`/api/projects/${id}`);
      if (!res.ok) throw new Error('Project not found');
      const data = await res.json();
      setProject(data);
    } catch (error) {
      console.error('Failed to fetch project:', error);
      toast('Project not found', 'error');
      router.push('/projects');
    } finally {
      setLoading(false);
    }
  };

  const fetchLinkedEvents = async () => {
    try {
      const res = await fetch(`/api/events?linkedProjectId=${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setLinkedEvents(data.events || []);
    } catch (error) {
      console.error('Failed to fetch linked events:', error);
    }
  };

  const handleAddTransaction = async (transactionData: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/projects/${id}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(transactionData),
      });
      if (!res.ok) throw new Error('Failed to add transaction');
      await fetchProject();
      setShowAddTransaction(false);
      toast('Transaction added successfully', 'success');
    } catch (error) {
      console.error('Failed to add transaction:', error);
      toast('Failed to add transaction', 'error');
    }
  };

  const handleEditTransaction = async (transactionId: string, data: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/projects/${id}/transactions/${transactionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to update transaction');
      await fetchProject();
      setEditingTransaction(null);
      toast('Transaction updated', 'success');
    } catch (error) {
      console.error('Failed to update transaction:', error);
      toast('Failed to update transaction', 'error');
    }
  };

  const handleDeleteTransaction = async (transactionId: string) => {
    try {
      const res = await fetch(`/api/projects/${id}/transactions/${transactionId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete transaction');
      await fetchProject();
      toast('Transaction deleted', 'success');
    } catch (error) {
      console.error('Failed to delete transaction:', error);
      toast('Failed to delete transaction', 'error');
    }
  };

  const handleEditProject = async (data: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to update project');
      await fetchProject();
      setShowEditProject(false);
      toast('Project updated', 'success');
    } catch (error) {
      console.error('Failed to update project:', error);
      toast('Failed to update project', 'error');
    }
  };

  // Helper to parse various date formats from API/Firestore
  const parseDate = (dateValue: unknown): Date => {
    if (!dateValue) return new Date();
    if (typeof dateValue === 'string') return new Date(dateValue);
    if (dateValue instanceof Date) return dateValue;
    // Firestore Timestamp serialized to JSON: { _seconds, _nanoseconds }
    if (typeof dateValue === 'object' && '_seconds' in (dateValue as object)) {
      return new Date((dateValue as { _seconds: number })._seconds * 1000);
    }
    // Firestore Timestamp with toDate method
    if (typeof dateValue === 'object' && 'toDate' in (dateValue as object)) {
      return (dateValue as { toDate: () => Date }).toDate();
    }
    return new Date();
  };

  const allTransactions = project?.transactions || [];

  // Extract unique contributor names for filter dropdown (must be before early returns - rules of hooks)
  const uniqueContributors = useMemo(() => {
    const contributors = new Set<string>();
    allTransactions.forEach(txn => {
      if (txn.contributorName) contributors.add(txn.contributorName);
    });
    return Array.from(contributors).sort();
  }, [allTransactions]);

  // Apply filters to transactions (must be before early returns - rules of hooks)
  const filteredTransactions = useMemo(() => {
    return allTransactions.filter(txn => {
      // Type filter
      if (filterType !== 'all' && txn.type !== filterType) return false;

      // Contributor filter
      if (filterContributor !== 'all') {
        if (txn.contributorName !== filterContributor) return false;
      }

      return true;
    });
  }, [allTransactions, filterType, filterContributor]);

  const isFiltered = filterType !== 'all' || filterContributor !== 'all';

  if (loading) {
    return <div className="animate-pulse space-y-4"><div className="h-8 w-48 bg-surface rounded" /></div>;
  }

  if (!project) return null;

  const sortedTransactions = [...filteredTransactions].sort((a, b) => {
    const dateA = parseDate(a.date);
    const dateB = parseDate(b.date);
    return dateB.getTime() - dateA.getTime();
  });

  // Group transactions by month (current year) or year (older)
  const currentYear = new Date().getFullYear();
  const groupedTransactions = sortedTransactions.reduce((groups, txn) => {
    const date = parseDate(txn.date);
    const txnYear = date.getFullYear();
    // Current year: group by month, older years: group by year
    const groupKey = txnYear === currentYear
      ? date.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })
      : txnYear.toString();
    if (!groups[groupKey]) {
      groups[groupKey] = [];
    }
    groups[groupKey].push(txn);
    return groups;
  }, {} as Record<string, typeof sortedTransactions>);

  // Calculate balance from ALL transactions (always accurate - not filtered)
  const calculatedBalance = allTransactions.reduce((sum, txn) => {
    return sum + (txn.type === 'contribution' ? txn.amount : -txn.amount);
  }, 0);

  // Calculate totals for summary (from filtered transactions)
  const totalContributions = filteredTransactions
    .filter(t => t.type === 'contribution')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalPayments = filteredTransactions
    .filter(t => t.type === 'payment')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalEventPayments = filteredTransactions
    .filter(t => t.type === 'event_payment')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalOutflows = totalPayments + totalEventPayments;

  // Clear all filters
  const clearFilters = () => {
    setFilterType('all');
    setFilterContributor('all');
  };

  // Handle export - exports filtered transactions
  const handleExport = () => {
    // Create a copy of project with filtered transactions
    const filteredProject = {
      ...project,
      transactions: filteredTransactions,
    };
    generateProjectPDF(filteredProject);
  };

  return (
    <div className="space-y-4 pb-20">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">{project.name}</h1>
          {project.description && (
            <p className="text-sm text-text-secondary mt-1">{project.description}</p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleExport}
            className="p-2 rounded-lg hover:bg-surface text-text-secondary"
            title={isFiltered ? `Export filtered (${filteredTransactions.length} transactions)` : 'Export as PDF'}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </button>
          <button
            onClick={() => setShowEditProject(true)}
            className="p-2 rounded-lg hover:bg-surface text-text-secondary"
            title="Edit project"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Edit project form */}
      {showEditProject && (
        <ProjectEditForm
          project={project}
          onSave={handleEditProject}
          onCancel={() => setShowEditProject(false)}
        />
      )}

      {/* Pool Summary - Money Flow */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        {/* Available Balance - Hero */}
        <div className="p-4 border-b border-border">
          <p className="text-xs text-text-secondary mb-1">Available Balance</p>
          <p className={`text-2xl font-bold ${calculatedBalance >= 0 ? 'text-primary' : 'text-error'}`}>
            <AmountDisplay amount={calculatedBalance} size="lg" />
          </p>
          {project.targetAmount && project.targetAmount > 0 && (
            <div className="mt-3">
              <div className="flex justify-between text-xs text-text-secondary mb-1">
                <span>Target</span>
                <AmountDisplay amount={project.targetAmount} size="xs" />
              </div>
              <div className="h-1.5 bg-background rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all"
                  style={{ width: `${Math.min(100, (totalContributions / project.targetAmount) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-text-secondary mt-1">
                {Math.round((totalContributions / project.targetAmount) * 100)}% of target raised
              </p>
            </div>
          )}
        </div>

        {/* Money Flow Breakdown */}
        <div className="p-4 space-y-3">
          {/* Total Raised */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-success"></div>
              <span className="text-sm text-text-primary">Total Raised</span>
            </div>
            <span className="text-sm font-medium text-success">
              +<AmountDisplay amount={totalContributions} size="sm" />
            </span>
          </div>

          {/* Event Expenses */}
          {totalEventPayments > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-primary"></div>
                <span className="text-sm text-text-primary">Event Expenses</span>
              </div>
              <span className="text-sm font-medium text-error">
                -<AmountDisplay amount={totalEventPayments} size="sm" />
              </span>
            </div>
          )}

          {/* Other Payments */}
          {totalPayments > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-text-secondary"></div>
                <span className="text-sm text-text-primary">Other Payments</span>
              </div>
              <span className="text-sm font-medium text-error">
                -<AmountDisplay amount={totalPayments} size="sm" />
              </span>
            </div>
          )}

        </div>
      </div>

      {/* Linked Events */}
      {linkedEvents.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-medium text-text-secondary">Linked Events</h2>
          <div className="space-y-2">
            {linkedEvents.map((event) => {
              const progressPercent = event.totalQuoted > 0
                ? Math.round((event.totalPaid / event.totalQuoted) * 100)
                : 0;

              const statusColors: Record<string, string> = {
                planning: 'bg-blue-500/10 text-blue-500',
                confirmed: 'bg-primary/10 text-primary',
                in_progress: 'bg-yellow-500/10 text-yellow-500',
                completed: 'bg-success/10 text-success',
                cancelled: 'bg-text-secondary/10 text-text-secondary',
              };

              return (
                <Link
                  key={event.id}
                  href={`/events/${event.id}`}
                  className="flex items-center justify-between gap-3 bg-surface border border-border rounded-xl p-3 hover:border-primary/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Progress circle */}
                    <div className="relative w-10 h-10 shrink-0">
                      <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3" className="text-background" />
                        <circle
                          cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3"
                          strokeDasharray={`${progressPercent} 100`}
                          className={progressPercent === 100 ? 'text-success' : 'text-primary'}
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-xs font-medium text-text-primary">
                        {progressPercent}%
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text-primary truncate">{event.name}</p>
                      <span className={`inline-block px-1.5 py-0.5 rounded text-xs font-medium ${statusColors[event.status] || statusColors.planning}`}>
                        {event.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                  <svg className="w-5 h-5 text-text-secondary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Add transaction button */}
      <button
        onClick={() => setShowAddTransaction(true)}
        className="w-full py-2.5 rounded-lg bg-primary text-background font-medium text-sm"
      >
        + Add Contribution / Payment
      </button>

      {/* Add transaction form */}
      {showAddTransaction && (
        <TransactionForm
          onSave={handleAddTransaction}
          onCancel={() => setShowAddTransaction(false)}
        />
      )}

      {/* Edit transaction form */}
      {editingTransaction && (
        <EditTransactionForm
          transaction={editingTransaction}
          parseDate={parseDate}
          onSave={(data) => handleEditTransaction(editingTransaction.id, data)}
          onCancel={() => setEditingTransaction(null)}
        />
      )}

      {/* Filter Bar */}
      <div className="bg-surface border border-border rounded-xl p-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-text-secondary shrink-0">Filter:</span>

          {/* Type Filter */}
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-border bg-background text-text-primary text-xs focus:outline-none focus:border-primary"
          >
            <option value="all">All Types</option>
            <option value="contribution">Contributions</option>
            <option value="payment">Direct Payments</option>
            <option value="event_payment">Event Payments</option>
          </select>

          {/* Contributor Filter */}
          {uniqueContributors.length > 0 && (
            <select
              value={filterContributor}
              onChange={(e) => setFilterContributor(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-border bg-background text-text-primary text-xs focus:outline-none focus:border-primary"
            >
              <option value="all">All Contributors</option>
              {uniqueContributors.map(contributor => (
                <option key={contributor} value={contributor}>{contributor}</option>
              ))}
            </select>
          )}

          {/* Clear Filters */}
          {isFiltered && (
            <button
              onClick={clearFilters}
              className="px-2 py-1.5 rounded-lg text-xs text-primary hover:bg-primary/10 flex items-center gap-1"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Clear
            </button>
          )}

          {/* Transaction count */}
          <span className="text-xs text-text-secondary ml-auto">
            {filteredTransactions.length} of {allTransactions.length} transactions
          </span>
        </div>
      </div>

      {/* Transactions */}
      <div className="space-y-4">
        <h2 className="text-sm font-medium text-text-secondary">
          Transaction History{isFiltered && ' (filtered)'}
        </h2>
        {sortedTransactions.length === 0 ? (
          <p className="text-sm text-text-secondary text-center py-6">No transactions yet</p>
        ) : (
          Object.entries(groupedTransactions).map(([month, txns]) => (
            <div key={month} className="space-y-2">
              <h3 className="text-xs font-medium text-text-secondary sticky top-0 bg-background py-1">{month}</h3>
              <div className="space-y-2">
                {txns.map((txn) => (
                  <TransactionCard
                    key={txn.id}
                    transaction={txn}
                    parseDate={parseDate}
                    onEdit={() => setEditingTransaction(txn)}
                    onDelete={() => handleDeleteTransaction(txn.id)}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function TransactionCard({
  transaction,
  parseDate,
  onEdit,
  onDelete,
}: {
  transaction: Partial<ProjectTransaction> & { id: string; eventId?: string; eventItemName?: string };
  parseDate: (d: unknown) => Date;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const date = parseDate(transaction.date);
  const dayLabel = date.getDate();
  const isContribution = transaction.type === 'contribution';
  const isEventPayment = transaction.type === 'event_payment';

  if (confirmDelete) {
    return (
      <div className="flex items-center justify-between gap-3 bg-surface border border-error/50 rounded-lg p-3">
        <span className="text-sm text-text-primary">Delete this transaction?</span>
        <div className="flex gap-2">
          <button
            onClick={() => setConfirmDelete(false)}
            className="px-3 py-1 rounded text-xs text-text-secondary border border-border"
          >
            Cancel
          </button>
          <button
            onClick={onDelete}
            className="px-3 py-1 rounded text-xs text-white bg-error"
          >
            Delete
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 bg-surface border border-border rounded-lg p-3">
      {/* Day badge */}
      <div className="w-10 h-10 rounded-lg bg-background flex items-center justify-center shrink-0">
        <span className="text-sm font-semibold text-text-primary">{dayLabel}</span>
      </div>

      {/* Details */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate">{transaction.description}</p>
        <div className="flex items-center gap-2 flex-wrap">
          {transaction.contributorName && (
            <p className="text-xs text-text-secondary">From: {transaction.contributorName}</p>
          )}
          {isEventPayment && transaction.eventId && (
            <Link
              href={`/events/${transaction.eventId}`}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              Event
            </Link>
          )}
          {transaction.receiptId && (
            <Link
              href={`/receipts/${transaction.receiptId}`}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Receipt
            </Link>
          )}
        </div>
      </div>

      {/* Amount */}
      <div className={`text-sm font-semibold shrink-0 ${isContribution ? 'text-success' : isEventPayment ? 'text-primary' : 'text-error'}`}>
        {isContribution ? '+' : '-'}<AmountDisplay amount={transaction.amount ?? 0} size="sm" />
      </div>

      {/* Action buttons - always visible (but limited for event payments) */}
      <div className="flex shrink-0">
        {isEventPayment ? (
          <span className="text-xs text-text-secondary/50 px-2">via event</span>
        ) : (
          <>
            <button
              onClick={onEdit}
              className="p-1.5 rounded text-text-secondary/50 hover:text-text-secondary hover:bg-background"
              title="Edit"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              className="p-1.5 rounded text-text-secondary/50 hover:text-error hover:bg-background"
              title="Delete"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function TransactionForm({ onSave, onCancel }: {
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const [type, setType] = useState<'contribution' | 'payment'>('contribution');
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState('');
  const [contributorName, setContributorName] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [receiptId, setReceiptId] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) {
      toast('Amount must be positive', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        type,
        amount,
        description,
        contributorName: contributorName || undefined,
        date,
        receiptId,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50">
      <div className="bg-surface border border-border rounded-t-2xl sm:rounded-xl w-full sm:max-w-md max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-text-primary">Add Transaction</h3>
            <button type="button" onClick={onCancel} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-background text-text-secondary">
              ✕
            </button>
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
            >
              <option value="contribution">💰 Contribution (Money IN)</option>
              <option value="payment">💳 Payment (Money OUT)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Amount</label>
            <CurrencyInput value={amount} onChange={setAmount} />
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Description</label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={type === 'contribution' ? 'e.g., First installment' : 'e.g., Materials deposit'}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
            />
          </div>

          {type === 'contribution' && (
            <div>
              <label className="block text-xs text-text-secondary mb-1">Contributor Name (optional)</label>
              <input
                value={contributorName}
                onChange={(e) => setContributorName(e.target.value)}
                placeholder="e.g., Uncle Joe"
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
              />
            </div>
          )}

          {type === 'payment' && (
            <div>
              <label className="block text-xs text-text-secondary mb-1">Receipt (optional)</label>
              <InlineReceiptCapture
                onCaptured={(id) => setReceiptId(id)}
                onError={(msg) => toast(msg, 'error')}
              />
            </div>
          )}

          <DateInput
            label="Date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onCancel} className="flex-1 py-2.5 rounded-lg border border-border text-text-secondary text-sm font-medium">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-lg bg-primary text-background font-medium text-sm disabled:opacity-50">
              {saving ? 'Adding...' : 'Add Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditTransactionForm({
  transaction,
  parseDate,
  onSave,
  onCancel,
}: {
  transaction: Partial<ProjectTransaction> & { id: string };
  parseDate: (d: unknown) => Date;
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const isEventPayment = transaction.type === 'event_payment';
  const initialType = isEventPayment ? 'payment' : (transaction.type ?? 'contribution');
  const [type, setType] = useState<'contribution' | 'payment'>(initialType as 'contribution' | 'payment');
  const [amount, setAmount] = useState(transaction.amount ?? 0);
  const [description, setDescription] = useState(transaction.description ?? '');
  const [contributorName, setContributorName] = useState(transaction.contributorName || '');
  const [date, setDate] = useState(parseDate(transaction.date).toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  // Event payments cannot be edited (they're synced from events)
  if (isEventPayment) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50">
        <div className="bg-surface border border-border rounded-t-2xl sm:rounded-xl w-full sm:max-w-md p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-text-primary">Event Payment</h3>
            <button type="button" onClick={onCancel} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-background text-text-secondary">
              ✕
            </button>
          </div>
          <p className="text-sm text-text-secondary">
            This payment is linked to an event and cannot be edited directly.
            To modify or delete it, go to the linked event.
          </p>
          <button onClick={onCancel} className="w-full py-2.5 rounded-lg border border-border text-text-secondary text-sm font-medium">
            Close
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || amount <= 0) {
      toast('Amount must be positive', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        type,
        amount,
        description,
        contributorName: contributorName || undefined,
        date,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50">
      <div className="bg-surface border border-border rounded-t-2xl sm:rounded-xl w-full sm:max-w-md max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-text-primary">Edit Transaction</h3>
            <button type="button" onClick={onCancel} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-background text-text-secondary">
              ✕
            </button>
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
            >
              <option value="contribution">Contribution (Money IN)</option>
              <option value="payment">Payment (Money OUT)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Amount</label>
            <CurrencyInput value={amount} onChange={setAmount} />
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Description</label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
            />
          </div>

          {type === 'contribution' && (
            <div>
              <label className="block text-xs text-text-secondary mb-1">Contributor Name (optional)</label>
              <input
                value={contributorName}
                onChange={(e) => setContributorName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
              />
            </div>
          )}

          <DateInput
            label="Date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onCancel} className="flex-1 py-2.5 rounded-lg border border-border text-text-secondary text-sm font-medium">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-lg bg-primary text-background font-medium text-sm disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProjectEditForm({
  project,
  onSave,
  onCancel,
}: {
  project: Project;
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description || '');
  const [type, setType] = useState(project.type);
  const [targetAmount, setTargetAmount] = useState(project.targetAmount || 0);
  const [status, setStatus] = useState(project.status);
  const [showContributorNames, setShowContributorNames] = useState(project.shareSettings?.showContributorNames || false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast('Name is required', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim() || null,
        type,
        targetAmount: targetAmount || null,
        status,
        shareSettings: { showContributorNames },
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50">
      <div className="bg-surface border border-border rounded-t-2xl sm:rounded-xl w-full sm:max-w-md max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-text-primary">Edit Project</h3>
            <button type="button" onClick={onCancel} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-background text-text-secondary">
              ✕
            </button>
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Description (optional)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-text-secondary mb-1">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as typeof type)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
              >
                <option value="construction">Construction</option>
                <option value="family">Family</option>
                <option value="event">Event</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-text-secondary mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-text-primary text-sm focus:outline-none focus:border-primary"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-text-secondary mb-1">Target Amount (optional)</label>
            <CurrencyInput value={targetAmount} onChange={setTargetAmount} />
          </div>

          {/* Share Settings */}
          <div className="bg-background rounded-lg p-3">
            <p className="text-xs text-text-secondary mb-2">Share Settings</p>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showContributorNames}
                onChange={(e) => setShowContributorNames(e.target.checked)}
                className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
              />
              <span className="text-sm text-text-primary">Show contributor names in share view</span>
            </label>
            <p className="text-xs text-text-secondary mt-1 pl-6">
              When enabled, guests viewing via event share link can see who contributed
            </p>
          </div>

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onCancel} className="flex-1 py-2.5 rounded-lg border border-border text-text-secondary text-sm font-medium">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-lg bg-primary text-background font-medium text-sm disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
