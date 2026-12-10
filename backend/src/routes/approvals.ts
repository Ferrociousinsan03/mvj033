import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { logAudit } from '../services/auditService';
import { recomputePaperStatus, REQUIRED_APPROVALS, TOTAL_TRUSTEES } from '../services/approvalService';
import { createNotification } from '../services/notificationService';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/approvals/mine
 * Trustee-only. Lists every approval row assigned to the logged-in
 * trustee, joined with the paper and exam info they need to review.
 */
router.get('/mine', requireRole('trustee'), async (req: AuthedRequest, res) => {
  const { data, error } = await supabaseAdmin
    .from('paper_approvals')
    .select('*, papers(id, version, total_marks, status, exam_id, exams(title))')
    .eq('trustee_id', req.profile!.id)
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ approvals: data });
});

/**
 * GET /api/approvals/paper/:paperId
 * Status board for one paper: every trustee's decision. Admins and
 * trustees may view (admins need it to track progress; trustees to see
 * where the quorum stands).
 */
router.get(
  '/paper/:paperId',
  requireRole('trustee', 'super_admin', 'institution_admin'),
  async (req, res) => {
    const { data, error } = await supabaseAdmin
      .from('paper_approvals')
      .select('*, profiles(full_name, email)')
      .eq('paper_id', req.params.paperId)
      .order('created_at', { ascending: true });

    if (error) return res.status(500).json({ error: error.message });
    res.json({ approvals: data });
  }
);

/**
 * POST /api/approvals/:id/decide
 * Body: { decision: 'approved' | 'rejected', comment?: string }
 * Trustee-only, and only for their own assigned approval row. Records
 * the decision, recomputes the paper's overall status against the
 * 3-of-5 quorum, and notifies the admin once quorum is reached either
 * way.
 */
router.post('/:id/decide', requireRole('trustee'), async (req: AuthedRequest, res) => {
  const { id } = req.params;
  const { decision, comment } = req.body ?? {};

  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: "decision must be 'approved' or 'rejected'" });
  }

  const { data: approval, error: fetchError } = await supabaseAdmin
    .from('paper_approvals')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !approval) {
    return res.status(404).json({ error: 'Approval record not found' });
  }
  if (approval.trustee_id !== req.profile!.id) {
    return res.status(403).json({ error: 'You can only decide on your own assigned approvals' });
  }

  const { error: updateError } = await supabaseAdmin
    .from('paper_approvals')
    .update({ decision, comment: comment ?? null, decided_at: new Date().toISOString() })
    .eq('id', id);

  if (updateError) return res.status(400).json({ error: updateError.message });

  const result = await recomputePaperStatus(approval.paper_id);

  await logAudit({
    actorId: req.profile!.id,
    action: decision === 'approved' ? 'paper.approval.approved' : 'paper.approval.rejected',
    entityType: 'paper',
    entityId: approval.paper_id,
    metadata: { comment, ...result },
  });

  if (result.status === 'approved' || result.status === 'rejected') {
    const { data: paper } = await supabaseAdmin
      .from('papers')
      .select('generated_by, exam_id, version')
      .eq('id', approval.paper_id)
      .single();

    if (paper?.generated_by) {
      await createNotification({
        recipientId: paper.generated_by,
        title: `Paper ${result.status}`,
        message: `Paper version ${paper.version} was ${result.status} by the trustee board (${result.approvedCount}/${TOTAL_TRUSTEES} approved, need ${REQUIRED_APPROVALS}).`,
        type: result.status === 'approved' ? 'info' : 'warning',
        relatedEntityType: 'paper',
        relatedEntityId: approval.paper_id,
      });
    }
  }

  res.json({ decision, paperStatus: result });
});

export default router;
