import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { logAudit } from '../services/auditService';
import {
  selectQuestionsForPaper,
  calculateTotalMarks,
  PaperGenerationError,
  DEFAULT_QUESTIONS_PER_TOPIC,
  DEFAULT_TOPIC_COUNT,
} from '../services/paperGenerationService';
import { renderPaperPdf } from '../services/pdfService';
import { sha256HexBuffer } from '../services/hashService';
import { createPendingApprovalsForPaper } from '../services/approvalService';
import { Question } from '../types/models';

const router = Router();
router.use(requireAuth);

const CAN_MANAGE_EXAMS = ['super_admin', 'institution_admin'] as const;
const PAPERS_BUCKET = 'exam-papers';

async function ensureBucketExists() {
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  if (!buckets?.some((b) => b.name === PAPERS_BUCKET)) {
    await supabaseAdmin.storage.createBucket(PAPERS_BUCKET, { public: false });
  }
}

/**
 * GET /api/exams — list all exams.
 */
router.get('/', async (_req, res) => {
  const { data, error } = await supabaseAdmin
    .from('exams')
    .select('*, subjects(name)')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ exams: data });
});

/**
 * GET /api/exams/:id/papers — list all paper versions for an exam.
 */
router.get('/:id/papers', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('papers')
    .select('*')
    .eq('exam_id', req.params.id)
    .order('version', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ papers: data });
});

/**
 * POST /api/exams — create an exam. Admin-only.
 */
router.post('/', requireRole(...CAN_MANAGE_EXAMS), async (req: AuthedRequest, res) => {
  const { title, subject_id } = req.body ?? {};
  if (!title || !subject_id) {
    return res.status(400).json({ error: 'title and subject_id are required' });
  }

  const { data, error } = await supabaseAdmin
    .from('exams')
    .insert({ title, subject_id, created_by: req.profile!.id, status: 'draft' })
    .select()
    .single();

  if (error) return res.status(400).json({ error: error.message });

  await logAudit({
    actorId: req.profile!.id,
    action: 'exam.created',
    entityType: 'exam',
    entityId: data.id,
  });

  res.status(201).json({ exam: data });
});

/**
 * POST /api/exams/:id/generate-paper
 * Generates a new paper version for this exam using the default
 * configuration (10 topics x 9 questions = 90 questions), renders it to
 * PDF, uploads to Supabase Storage, and records the SHA-256 hash of the
 * generated PDF for later integrity verification.
 */
router.post(
  '/:id/generate-paper',
  requireRole(...CAN_MANAGE_EXAMS),
  async (req: AuthedRequest, res) => {
    const { id: examId } = req.params;

    const { data: exam, error: examError } = await supabaseAdmin
      .from('exams')
      .select('*, subjects(name)')
      .eq('id', examId)
      .single();

    if (examError || !exam) {
      return res.status(404).json({ error: 'Exam not found' });
    }
    if (!exam.subject_id) {
      return res.status(400).json({ error: 'Exam has no subject configured' });
    }

    let questions: Question[];
    try {
      questions = await selectQuestionsForPaper(exam.subject_id);
    } catch (e) {
      if (e instanceof PaperGenerationError) {
        return res.status(422).json({
          error: e.message,
          requirement: `${DEFAULT_TOPIC_COUNT} topics x ${DEFAULT_QUESTIONS_PER_TOPIC} questions = ${
            DEFAULT_TOPIC_COUNT * DEFAULT_QUESTIONS_PER_TOPIC
          } total`,
        });
      }
      throw e;
    }

    const totalMarks = calculateTotalMarks(questions);

    const { data: existingVersions } = await supabaseAdmin
      .from('papers')
      .select('version')
      .eq('exam_id', examId)
      .order('version', { ascending: false })
      .limit(1);

    const nextVersion = (existingVersions?.[0]?.version ?? 0) + 1;

    const pdfBytes = await renderPaperPdf({
      examTitle: exam.title,
      subjectName: (exam as any).subjects?.name ?? 'Unknown Subject',
      totalMarks,
      version: nextVersion,
      questions,
    });

    const pdfHash = sha256HexBuffer(Buffer.from(pdfBytes));
    const storagePath = `${examId}/v${nextVersion}.pdf`;

    await ensureBucketExists();
    const { error: uploadError } = await supabaseAdmin.storage
      .from(PAPERS_BUCKET)
      .upload(storagePath, Buffer.from(pdfBytes), {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      return res.status(500).json({ error: `Failed to store paper PDF: ${uploadError.message}` });
    }

    const { data: paper, error: paperError } = await supabaseAdmin
      .from('papers')
      .insert({
        exam_id: examId,
        version: nextVersion,
        question_ids: questions.map((q) => q.id),
        total_marks: totalMarks,
        file_url: storagePath,
        sha256_hash: pdfHash,
        status: 'pending_approval',
        generated_by: req.profile!.id,
      })
      .select()
      .single();

    if (paperError) {
      return res.status(400).json({ error: paperError.message });
    }

    // Every new paper version (first generation OR regeneration) requires
    // fresh approvals from all 5 trustees — prior-version decisions never
    // carry over, since the content changed.
    await createPendingApprovalsForPaper(paper.id);
    await supabaseAdmin.from('exams').update({ status: 'pending_approval' }).eq('id', examId);

    await logAudit({
      actorId: req.profile!.id,
      action: 'paper.generated',
      entityType: 'paper',
      entityId: paper.id,
      metadata: { exam_id: examId, version: nextVersion, question_count: questions.length, total_marks: totalMarks },
    });

    res.status(201).json({ paper });
  }
);

/**
 * GET /api/exams/papers/:paperId/download
 * Streams the generated PDF back. Phase 2 scope: any authenticated user
 * with exam-management rights can download for review; centre-specific
 * encrypted distribution and access control come in Phase 4.
 */
router.get(
  '/papers/:paperId/download',
  requireRole(...CAN_MANAGE_EXAMS, 'trustee'),
  async (req: AuthedRequest, res) => {
    const { data: paper, error } = await supabaseAdmin
      .from('papers')
      .select('*')
      .eq('id', req.params.paperId)
      .single();

    if (error || !paper || !paper.file_url) {
      return res.status(404).json({ error: 'Paper not found' });
    }

    const { data: file, error: downloadError } = await supabaseAdmin.storage
      .from(PAPERS_BUCKET)
      .download(paper.file_url);

    if (downloadError || !file) {
      return res.status(500).json({ error: 'Failed to retrieve paper file' });
    }

    await logAudit({
      actorId: req.profile!.id,
      action: 'paper.downloaded',
      entityType: 'paper',
      entityId: paper.id,
    });

    const buffer = Buffer.from(await file.arrayBuffer());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="paper-v${paper.version}.pdf"`);
    res.send(buffer);
  }
);

export default router;
