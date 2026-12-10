import { Router } from 'express';
import multer from 'multer';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { logAudit } from '../services/auditService';
import { extractTextFromImage, extractTextFromPdf, detectFileKind } from '../services/ocrService';
import { splitIntoCandidateChunks, findMatchesForChunk, identifyPotentialSources } from '../services/matchingService';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
});

const UPLOADS_BUCKET = 'investigation-uploads';

async function ensureBucketExists() {
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  if (!buckets?.some((b) => b.name === UPLOADS_BUCKET)) {
    await supabaseAdmin.storage.createBucket(UPLOADS_BUCKET, { public: false });
  }
}

/**
 * GET /api/investigations
 * Investigators see only their own; admins see all.
 */
router.get('/', async (req: AuthedRequest, res) => {
  let query = supabaseAdmin.from('investigations').select('*').order('created_at', { ascending: false });
  if (req.profile!.role === 'investigator') {
    query = query.eq('investigator_id', req.profile!.id);
  } else if (!['super_admin', 'institution_admin'].includes(req.profile!.role)) {
    return res.status(403).json({ error: 'Not permitted to view investigations' });
  }

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json({ investigations: data });
});

/**
 * GET /api/investigations/:id
 * Full report including matches, framed explicitly as leads.
 */
router.get('/:id', async (req: AuthedRequest, res) => {
  const { data: investigation, error } = await supabaseAdmin
    .from('investigations')
    .select('*')
    .eq('id', req.params.id)
    .single();

  if (error || !investigation) return res.status(404).json({ error: 'Investigation not found' });

  if (
    req.profile!.role === 'investigator' &&
    investigation.investigator_id !== req.profile!.id
  ) {
    return res.status(403).json({ error: 'Not your investigation' });
  }

  const { data: matches } = await supabaseAdmin
    .from('investigation_matches')
    .select('*, questions(question_text, topic_id)')
    .eq('investigation_id', investigation.id)
    .order('similarity_score', { ascending: false });

  res.json({ investigation, matches });
});

/**
 * POST /api/investigations
 * Investigator-only. Upload a suspected leaked paper (image or PDF),
 * run OCR/text extraction, split into candidate questions, match each
 * against the active question bank, and store a report. Processing
 * happens synchronously in this request — acceptable for hackathon
 * scale (single-digit MB files, hundreds of questions); a production
 * build would queue this.
 */
router.post(
  '/',
  requireRole('investigator'),
  upload.single('file'),
  async (req: AuthedRequest, res) => {
    const { title } = req.body ?? {};
    const file = req.file;

    if (!file) return res.status(400).json({ error: 'file is required (multipart field "file")' });
    if (!title) return res.status(400).json({ error: 'title is required' });

    const kind = detectFileKind(file.mimetype, file.originalname);
    if (kind === 'unknown') {
      return res.status(400).json({ error: 'Only image (jpg/png) or PDF uploads are supported' });
    }

    await ensureBucketExists();
    const storagePath = `${req.profile!.id}/${Date.now()}_${file.originalname}`;
    await supabaseAdmin.storage.from(UPLOADS_BUCKET).upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      upsert: true,
    });

    const { data: investigation, error: insertError } = await supabaseAdmin
      .from('investigations')
      .insert({
        title,
        investigator_id: req.profile!.id,
        uploaded_file_url: storagePath,
        status: 'processing',
      })
      .select()
      .single();

    if (insertError) return res.status(400).json({ error: insertError.message });

    await logAudit({
      actorId: req.profile!.id,
      action: 'investigation.created',
      entityType: 'investigation',
      entityId: investigation.id,
    });

    // Respond immediately with the created record; run extraction +
    // matching, then update status when done. For hackathon scope we
    // await it in-request (simpler, no job queue) but still structure
    // it so the client could poll /:id if this were made async later.
    try {
      let extractedText = '';
      let extractionNote: string | null = null;

      if (kind === 'image') {
        extractedText = await extractTextFromImage(file.buffer);
      } else {
        const pdfResult = await extractTextFromPdf(file.buffer);
        extractedText = pdfResult.text;
        if (!pdfResult.hadTextLayer) {
          extractionNote =
            'This PDF has no embedded text layer (likely a scanned image inside a PDF wrapper). ' +
            'OCR of PDF page images is not yet supported in this build — upload the pages as ' +
            'individual images (JPG/PNG) instead for OCR extraction.';
        }
      }

      const chunks = splitIntoCandidateChunks(extractedText);
      const allMatches: any[] = [];
      const allMatchedQuestionIds: string[] = [];

      for (const chunk of chunks) {
        const matches = await findMatchesForChunk(chunk);
        for (const m of matches) {
          allMatches.push({ investigation_id: investigation.id, ...m });
          allMatchedQuestionIds.push(m.matched_question_id);
        }
      }

      if (allMatches.length > 0) {
        await supabaseAdmin.from('investigation_matches').insert(allMatches);
      }

      const sources = await identifyPotentialSources(allMatchedQuestionIds);

      const report = {
        extracted_text_length: extractedText.length,
        extraction_note: extractionNote,
        candidate_chunks_found: chunks.length,
        total_matches_found: allMatches.length,
        exact_matches: allMatches.filter((m) => m.match_type === 'exact').length,
        partial_matches: allMatches.filter((m) => m.match_type === 'partial').length,
        similar_matches: allMatches.filter((m) => m.match_type === 'similar').length,
        suspected_source_papers: sources.papers,
        relevant_question_setters: sources.setters,
        disclaimer:
          'These are investigative leads based on automated text matching, not proof of who leaked ' +
          'the paper or how. Exact matches indicate the same question text appears in both documents; ' +
          'partial/similar matches indicate close wording and should be reviewed by a human investigator ' +
          'before any conclusion is drawn.',
      };

      await supabaseAdmin
        .from('investigations')
        .update({ extracted_text: extractedText, status: 'completed', report, completed_at: new Date().toISOString() })
        .eq('id', investigation.id);

      await logAudit({
        actorId: req.profile!.id,
        action: 'investigation.completed',
        entityType: 'investigation',
        entityId: investigation.id,
        metadata: { total_matches: allMatches.length },
      });

      res.status(201).json({ investigation: { ...investigation, status: 'completed', report } });
    } catch (err: any) {
      await supabaseAdmin
        .from('investigations')
        .update({ status: 'failed' })
        .eq('id', investigation.id);

      console.error('[investigations] processing failed:', err);
      res.status(500).json({
        error: 'Investigation created but processing failed: ' + err.message,
        investigation_id: investigation.id,
      });
    }
  }
);

export default router;
