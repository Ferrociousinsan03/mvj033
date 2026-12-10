import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { logAudit } from '../services/auditService';
import { encryptBuffer, decryptBuffer } from '../services/encryptionService';
import { createNotification } from '../services/notificationService';

const router = Router();
router.use(requireAuth);

const CAN_MANAGE_EXAMS = ['super_admin', 'institution_admin'] as const;
const PAPERS_BUCKET = 'exam-papers';
const DISTRIBUTION_BUCKET = 'paper-distributions';

async function ensureBucketExists(bucket: string) {
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  if (!buckets?.some((b) => b.name === bucket)) {
    await supabaseAdmin.storage.createBucket(bucket, { public: false });
  }
}

/**
 * GET /api/distributions/centres — list all exam centres. Admin-only
 * (needed to populate the assignment UI).
 */
router.get('/centres', requireRole(...CAN_MANAGE_EXAMS), async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('exam_centres').select('*').order('name');
  if (error) return res.status(500).json({ error: error.message });
  res.json({ centres: data });
});

/**
 * PUT /api/distributions/exams/:examId/schedule
 * Body: { scheduled_release_at: ISO datetime }
 * Admin schedules when an APPROVED exam's paper becomes accessible to
 * assigned centres. Cannot schedule a paper that hasn't reached quorum.
 */
router.put(
  '/exams/:examId/schedule',
  requireRole(...CAN_MANAGE_EXAMS),
  async (req: AuthedRequest, res) => {
    const { examId } = req.params;
    const { scheduled_release_at } = req.body ?? {};

    if (!scheduled_release_at || isNaN(Date.parse(scheduled_release_at))) {
      return res.status(400).json({ error: 'scheduled_release_at must be a valid ISO datetime' });
    }

    const { data: exam, error: examError } = await supabaseAdmin
      .from('exams')
      .select('*')
      .eq('id', examId)
      .single();

    if (examError || !exam) return res.status(404).json({ error: 'Exam not found' });
    // Allow scheduling from 'approved' (first schedule) and re-scheduling
    // from 'scheduled' or 'distributed' (admin changes the release time
    // after the fact). Never allow scheduling an exam that hasn't reached
    // trustee quorum yet.
    const schedulableStatuses = ['approved', 'scheduled', 'distributed'];
    if (!schedulableStatuses.includes(exam.status)) {
      return res.status(422).json({
        error: `Exam must be 'approved' before scheduling release (currently '${exam.status}')`,
      });
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('exams')
      .update({ scheduled_release_at, status: 'scheduled' })
      .eq('id', examId)
      .select()
      .single();

    if (updateError) return res.status(400).json({ error: updateError.message });

    await logAudit({
      actorId: req.profile!.id,
      action: 'exam.release_scheduled',
      entityType: 'exam',
      entityId: examId,
      metadata: { scheduled_release_at },
    });

    res.json({ exam: updated });
  }
);

/**
 * POST /api/distributions/papers/:paperId/assign
 * Body: { centre_ids: string[] }
 * Encrypts the approved paper's PDF with AES-256-GCM and creates one
 * paper_distributions row per centre, each with its own copy of the
 * ciphertext (same plaintext, independent IV per centre — defense in
 * depth, so one centre's package leaking doesn't help decrypt another's
 * even though they'd use the same server-side key either way).
 */
router.post(
  '/papers/:paperId/assign',
  requireRole(...CAN_MANAGE_EXAMS),
  async (req: AuthedRequest, res) => {
    const { paperId } = req.params;
    const { centre_ids } = req.body ?? {};

    if (!Array.isArray(centre_ids) || centre_ids.length === 0) {
      return res.status(400).json({ error: 'centre_ids must be a non-empty array' });
    }

    const { data: paper, error: paperError } = await supabaseAdmin
      .from('papers')
      .select('*, exams(status, scheduled_release_at, title)')
      .eq('id', paperId)
      .single();

    if (paperError || !paper) return res.status(404).json({ error: 'Paper not found' });
    if (paper.status !== 'approved') {
      return res.status(422).json({ error: `Paper must be 'approved' to distribute (currently '${paper.status}')` });
    }
    if (!paper.file_url) {
      return res.status(422).json({ error: 'Paper has no generated file to distribute' });
    }

    const { data: original, error: downloadError } = await supabaseAdmin.storage
      .from(PAPERS_BUCKET)
      .download(paper.file_url);

    if (downloadError || !original) {
      return res.status(500).json({ error: 'Failed to read original paper file' });
    }

    const plaintext = Buffer.from(await original.arrayBuffer());
    await ensureBucketExists(DISTRIBUTION_BUCKET);

    const results = [];
    for (const centreId of centre_ids as string[]) {
      const { ciphertext, ivBase64 } = encryptBuffer(plaintext);
      const storagePath = `${paperId}/${centreId}.enc`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from(DISTRIBUTION_BUCKET)
        .upload(storagePath, ciphertext, { contentType: 'application/octet-stream', upsert: true });

      if (uploadError) {
        results.push({ centre_id: centreId, ok: false, error: uploadError.message });
        continue;
      }

      const { data: distRow, error: distError } = await supabaseAdmin
        .from('paper_distributions')
        .upsert(
          {
            paper_id: paperId,
            centre_id: centreId,
            encrypted_file_url: storagePath,
            encryption_iv: ivBase64,
            assigned_by: req.profile!.id,
            assigned_at: new Date().toISOString(),
          },
          { onConflict: 'paper_id,centre_id' }
        )
        .select()
        .single();

      if (distError) {
        results.push({ centre_id: centreId, ok: false, error: distError.message });
        continue;
      }

      results.push({ centre_id: centreId, ok: true, distribution: distRow });

      const { data: centreUsers } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('role', 'exam_centre')
        .eq('centre_code', (await supabaseAdmin.from('exam_centres').select('centre_code').eq('id', centreId).single()).data?.centre_code);

      for (const u of centreUsers ?? []) {
        await createNotification({
          recipientId: u.id,
          title: 'Exam paper assigned',
          message: `"${(paper as any).exams?.title}" (v${paper.version}) has been assigned to your centre.`,
          type: 'info',
          relatedEntityType: 'paper',
          relatedEntityId: paperId,
        });
      }
    }

    await supabaseAdmin.from('papers').update({ status: 'distributed' }).eq('id', paperId);

    await logAudit({
      actorId: req.profile!.id,
      action: 'paper.distributed',
      entityType: 'paper',
      entityId: paperId,
      metadata: { centre_ids },
    });

    res.status(201).json({ results });
  }
);

/**
 * GET /api/distributions/mine
 * Exam-centre role. Lists papers assigned to the logged-in user's own
 * centre (matched via profiles.centre_code -> exam_centres.centre_code).
 * A centre can NEVER see distributions for any other centre.
 */
router.get('/mine', requireRole('exam_centre'), async (req: AuthedRequest, res) => {
  const centreCode = req.profile!.centre_code;
  if (!centreCode) {
    return res.status(400).json({ error: 'Your account has no centre_code configured' });
  }

  const { data: centre, error: centreError } = await supabaseAdmin
    .from('exam_centres')
    .select('id, name, centre_code')
    .eq('centre_code', centreCode)
    .single();

  if (centreError || !centre) {
    return res.status(404).json({ error: 'No exam centre found for your centre_code' });
  }

  const { data, error } = await supabaseAdmin
    .from('paper_distributions')
    .select('*, papers(id, version, total_marks, sha256_hash, exam_id, exams(title, scheduled_release_at, status))')
    .eq('centre_id', centre.id)
    .order('assigned_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  res.json({ centre, distributions: data });
});

/**
 * GET /api/distributions/:id/download
 * Exam-centre role. Decrypts and streams the paper ONLY if:
 *  1. This distribution belongs to the requester's own centre.
 *  2. The exam's scheduled_release_at has passed (release-time gate).
 * Tracks download count/time on success.
 */
router.get('/:id/download', requireRole('exam_centre'), async (req: AuthedRequest, res) => {
  const { data: dist, error } = await supabaseAdmin
    .from('paper_distributions')
    .select('*, exam_centres(centre_code), papers(sha256_hash, exams(scheduled_release_at, title))')
    .eq('id', req.params.id)
    .single();

  if (error || !dist) {
    return res.status(404).json({ error: 'Distribution not found' });
  }

  if ((dist as any).exam_centres?.centre_code !== req.profile!.centre_code) {
    return res.status(403).json({ error: 'This paper is not assigned to your centre' });
  }

  const releaseAt = (dist as any).papers?.exams?.scheduled_release_at;
  if (!releaseAt || new Date(releaseAt).getTime() > Date.now()) {
    return res.status(403).json({
      error: 'This paper is not yet released',
      scheduled_release_at: releaseAt ?? null,
    });
  }

  if (!dist.encrypted_file_url || !dist.encryption_iv) {
    return res.status(500).json({ error: 'Distribution package is incomplete' });
  }

  const { data: file, error: downloadError } = await supabaseAdmin.storage
    .from(DISTRIBUTION_BUCKET)
    .download(dist.encrypted_file_url);

  if (downloadError || !file) {
    return res.status(500).json({ error: 'Failed to retrieve encrypted package' });
  }

  const ciphertext = Buffer.from(await file.arrayBuffer());
  const plaintext = decryptBuffer(ciphertext, dist.encryption_iv);

  await supabaseAdmin
    .from('paper_distributions')
    .update({
      downloaded_at: new Date().toISOString(),
      download_count: (dist.download_count ?? 0) + 1,
    })
    .eq('id', dist.id);

  await logAudit({
    actorId: req.profile!.id,
    action: 'paper.distribution.downloaded',
    entityType: 'paper_distribution',
    entityId: dist.id,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="exam-paper.pdf"`);
  res.send(plaintext);
});

export default router;
