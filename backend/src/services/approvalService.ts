import { supabaseAdmin } from '../lib/supabase';
import { createNotification } from './notificationService';

export const REQUIRED_APPROVALS = 3;
export const TOTAL_TRUSTEES = 5;

/**
 * Ensures a pending_approval row exists for every active trustee against
 * this paper version, and notifies each trustee that a paper is waiting
 * on their review. Called right after a paper is generated/regenerated.
 */
export async function createPendingApprovalsForPaper(paperId: string) {
  const { data: trustees, error: trusteeError } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('role', 'trustee')
    .eq('is_active', true);

  if (trusteeError) throw new Error(trusteeError.message);

  const rows = (trustees ?? []).map((t) => ({
    paper_id: paperId,
    trustee_id: t.id,
    decision: 'pending' as const,
  }));

  if (rows.length === 0) return;

  const { error } = await supabaseAdmin
    .from('paper_approvals')
    .upsert(rows, { onConflict: 'paper_id,trustee_id', ignoreDuplicates: false });

  if (error) throw new Error(error.message);

  const { data: paper } = await supabaseAdmin
    .from('papers')
    .select('version, exams(title)')
    .eq('id', paperId)
    .single();

  const examTitle = (paper as any)?.exams?.title ?? 'an exam';
  const version = paper?.version ?? '?';

  for (const t of trustees ?? []) {
    await createNotification({
      recipientId: t.id,
      title: 'Paper approval needed',
      message: `"${examTitle}" (v${version}) is waiting for your review and approval.`,
      type: 'warning',
      relatedEntityType: 'paper',
      relatedEntityId: paperId,
    });
  }
}

/**
 * Recomputes a paper's status from its approval rows. If approvals reach
 * the quorum (>=3 of 5), the paper (and its parent exam) move to
 * 'approved'. If rejections make quorum impossible to reach even if every
 * remaining pending vote approved, the paper moves to 'rejected'. This is
 * called after every single trustee vote.
 */
export async function recomputePaperStatus(paperId: string) {
  const { data: approvals, error } = await supabaseAdmin
    .from('paper_approvals')
    .select('decision')
    .eq('paper_id', paperId);

  if (error) throw new Error(error.message);

  const total = approvals?.length ?? 0;
  const approvedCount = approvals?.filter((a) => a.decision === 'approved').length ?? 0;
  const rejectedCount = approvals?.filter((a) => a.decision === 'rejected').length ?? 0;
  const pendingCount = total - approvedCount - rejectedCount;

  let newStatus: 'approved' | 'rejected' | 'pending_approval' | null = null;

  if (approvedCount >= REQUIRED_APPROVALS) {
    newStatus = 'approved';
  } else if (approvedCount + pendingCount < REQUIRED_APPROVALS) {
    // Even if every still-pending trustee approves, quorum is unreachable.
    newStatus = 'rejected';
  } else {
    newStatus = 'pending_approval';
  }

  const { data: paper, error: paperError } = await supabaseAdmin
    .from('papers')
    .update({ status: newStatus })
    .eq('id', paperId)
    .select('exam_id')
    .single();

  if (paperError) throw new Error(paperError.message);

  if (newStatus === 'approved' || newStatus === 'rejected') {
    await supabaseAdmin.from('exams').update({ status: newStatus }).eq('id', paper.exam_id);
  }

  return { status: newStatus, approvedCount, rejectedCount, pendingCount, total };
}
