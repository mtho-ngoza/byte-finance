'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { AmountDisplay } from '@/components/shared/amount-display';

interface SharedProjectPageProps {
  params: Promise<{ token: string }>;
}

interface Contribution {
  id: string;
  amount: number;
  description?: string;
  date: unknown;
}

interface SharedProject {
  id: string;
  name: string;
  description?: string;
  targetAmount: number;
  currentAmount: number;
  status: string;
  deadline?: unknown;
  summary: {
    totalContributions: number;
    totalEventPayments: number;
    totalPayments: number;
    transactionCount: number;
    contributionCount: number;
  };
  contributions: Contribution[];
  linkedEventName: string;
  isSharedView: boolean;
}

export default function SharedProjectPage({ params }: SharedProjectPageProps) {
  const { token } = use(params);

  const [project, setProject] = useState<SharedProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchProject();
  }, [token]);

  const fetchProject = async () => {
    try {
      const res = await fetch(`/api/share/projects/via-event/${token}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        if (res.status === 404) {
          setError('Project not found or no project linked to this event.');
        } else {
          setError('Failed to load project.');
        }
        return;
      }
      const data = await res.json();
      setProject(data);
    } catch (err) {
      console.error('Failed to fetch project:', err);
      setError('Failed to load project.');
    } finally {
      setLoading(false);
    }
  };

  const parseDate = (dateValue: unknown): Date => {
    if (!dateValue) return new Date();
    if (typeof dateValue === 'string') return new Date(dateValue);
    if (dateValue instanceof Date) return dateValue;
    if (typeof dateValue === 'object' && '_seconds' in (dateValue as object)) {
      return new Date((dateValue as { _seconds: number })._seconds * 1000);
    }
    return new Date();
  };

  if (loading) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-48 bg-surface rounded" />
        <div className="h-24 bg-surface rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <div className="text-4xl mb-4">📊</div>
        <h1 className="text-xl font-semibold text-text-primary mb-2">Project Not Found</h1>
        <p className="text-sm text-text-secondary">{error}</p>
        <Link
          href={`/share/events/${token}`}
          className="inline-block mt-4 px-4 py-2 bg-primary text-background text-sm font-medium rounded-lg hover:bg-primary/90 transition-colors"
        >
          Back to Event
        </Link>
      </div>
    );
  }

  if (!project) return null;

  const deadline = project.deadline ? parseDate(project.deadline) : null;

  const statusColors: Record<string, string> = {
    active: 'bg-primary/10 text-primary',
    completed: 'bg-success/10 text-success',
    paused: 'bg-yellow-500/10 text-yellow-500',
    cancelled: 'bg-text-secondary/10 text-text-secondary',
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Back to Event */}
      <Link
        href={`/share/events/${token}`}
        className="inline-flex items-center gap-1 text-sm text-text-secondary hover:text-primary"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Back to {project.linkedEventName}
      </Link>

      {/* Header */}
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-xl font-semibold text-text-primary">{project.name}</h1>
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColors[project.status] || statusColors.active}`}>
            {project.status}
          </span>
        </div>
        {deadline && (
          <p className="text-sm text-text-secondary mt-0.5">
            Target: {deadline.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}
        {project.description && (
          <p className="text-sm text-text-secondary mt-1">{project.description}</p>
        )}
      </div>

      {/* Pool Summary - Money Flow */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        {/* Available Balance - Hero */}
        <div className="p-4 border-b border-border">
          <p className="text-xs text-text-secondary mb-1">Available Balance</p>
          <p className={`text-2xl font-bold ${project.currentAmount >= 0 ? 'text-primary' : 'text-error'}`}>
            <AmountDisplay amount={project.currentAmount} size="lg" />
          </p>
          {project.targetAmount > 0 && (
            <div className="mt-3">
              <div className="flex justify-between text-xs text-text-secondary mb-1">
                <span>Target</span>
                <AmountDisplay amount={project.targetAmount} size="xs" />
              </div>
              <div className="h-1.5 bg-background rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all"
                  style={{ width: `${Math.min(100, (project.summary.totalContributions / project.targetAmount) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-text-secondary mt-1">
                {Math.round((project.summary.totalContributions / project.targetAmount) * 100)}% of target raised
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
              <span className="text-xs text-text-secondary">({project.summary.contributionCount} contributions)</span>
            </div>
            <span className="text-sm font-medium text-success">
              +<AmountDisplay amount={project.summary.totalContributions} size="sm" />
            </span>
          </div>

          {/* Event Expenses */}
          {project.summary.totalEventPayments > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-primary"></div>
                <span className="text-sm text-text-primary">Event Expenses</span>
              </div>
              <span className="text-sm font-medium text-error">
                -<AmountDisplay amount={project.summary.totalEventPayments} size="sm" />
              </span>
            </div>
          )}

          {/* Other Payments */}
          {project.summary.totalPayments > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-text-secondary"></div>
                <span className="text-sm text-text-primary">Other Payments</span>
              </div>
              <span className="text-sm font-medium text-error">
                -<AmountDisplay amount={project.summary.totalPayments} size="sm" />
              </span>
            </div>
          )}

          {/* Divider & Balance */}
          <div className="border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-text-primary">Balance</span>
              <span className={`text-sm font-bold ${project.currentAmount >= 0 ? 'text-primary' : 'text-error'}`}>
                <AmountDisplay amount={project.currentAmount} size="sm" />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Contributions List */}
      {project.contributions.length > 0 && (
        <div className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="p-3 border-b border-border">
            <h3 className="font-semibold text-text-primary">Recent Contributions</h3>
          </div>
          <div className="divide-y divide-border max-h-80 overflow-y-auto">
            {project.contributions
              .sort((a, b) => {
                const dateA = parseDate(a.date).getTime();
                const dateB = parseDate(b.date).getTime();
                return dateB - dateA;
              })
              .map((contribution) => {
                const contribDate = parseDate(contribution.date);
                return (
                  <div key={contribution.id} className="p-3 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-text-primary">
                        {contribution.description || 'Contribution'}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {contribDate.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    <p className="text-sm font-medium text-success">
                      +<AmountDisplay amount={contribution.amount} size="sm" />
                    </p>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {project.contributions.length === 0 && (
        <div className="bg-surface border border-border rounded-xl p-6 text-center">
          <p className="text-text-secondary">No contributions yet</p>
        </div>
      )}
    </div>
  );
}
