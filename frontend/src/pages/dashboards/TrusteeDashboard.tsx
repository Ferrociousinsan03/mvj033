import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { api } from '../../lib/api';

interface ApprovalRow {
  id: string;
  paper_id: string;
  decision: 'pending' | 'approved' | 'rejected';
  comment: string | null;
  decided_at: string | null;
  papers: {
    id: string;
    version: number;
    total_marks: number;
    status: string;
    exam_id: string;
    exams: { title: string };
  };
}

export function TrusteeDashboard() {
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);

  async function load() {
    const data = await api<{ approvals: ApprovalRow[] }>('/approvals/mine');
    setApprovals(data.approvals);
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);

  async function handleDecide(approvalId: string, decision: 'approved' | 'rejected') {
    setError(null);
    setNotice(null);
    setSubmitting(approvalId);
    try {
      const result = await api<{ paperStatus: { status: string; approvedCount: number } }>(
        `/approvals/${approvalId}/decide`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, comment: commentDraft[approvalId] ?? '' }),
        }
      );
      setNotice(
        `Recorded. Paper is now "${result.paperStatus.status}" (${result.paperStatus.approvedCount}/5 approvals).`
      );
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(null);
    }
  }

  const pending = approvals.filter((a) => a.decision === 'pending');
  const decided = approvals.filter((a) => a.decision !== 'pending');

  return (
    <DashboardLayout title="Trustee">
      <div className="mx-auto max-w-4xl space-y-6">
        {error && (
          <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-md border border-emerald-800 bg-emerald-950 px-3 py-2 text-sm text-emerald-300">
            {notice}
          </div>
        )}

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Pending your review ({pending.length})</h3>
          {pending.length === 0 && <p className="text-sm text-slate-500">Nothing pending right now.</p>}
          <div className="space-y-3">
            {pending.map((a) => (
              <div key={a.id} className="rounded-md border border-slate-800 bg-slate-950 p-4">
                <p className="font-medium text-white">{a.papers.exams.title}</p>
                <p className="text-xs text-slate-500">
                  Paper v{a.papers.version} · {a.papers.total_marks} marks · overall status: {a.papers.status}
                </p>
                <textarea
                  placeholder="Optional comment"
                  value={commentDraft[a.id] ?? ''}
                  onChange={(e) => setCommentDraft({ ...commentDraft, [a.id]: e.target.value })}
                  rows={2}
                  className="mt-2 w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                />
                <div className="mt-2 flex gap-2">
                  <button
                    disabled={submitting === a.id}
                    onClick={() => handleDecide(a.id, 'approved')}
                    className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    disabled={submitting === a.id}
                    onClick={() => handleDecide(a.id, 'rejected')}
                    className="rounded-md bg-red-800 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Your decision history</h3>
          {decided.length === 0 && <p className="text-sm text-slate-500">No decisions made yet.</p>}
          <div className="space-y-2">
            {decided.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
              >
                <span className="text-slate-400">
                  {a.papers.exams.title} · v{a.papers.version}
                  {a.comment && <span className="text-slate-600"> — "{a.comment}"</span>}
                </span>
                <span
                  className={
                    a.decision === 'approved'
                      ? 'rounded bg-emerald-950 px-2 py-0.5 text-emerald-400'
                      : 'rounded bg-red-950 px-2 py-0.5 text-red-400'
                  }
                >
                  {a.decision}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
