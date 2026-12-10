import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';
import { hashQuestionText } from '../services/hashService';
import { logAudit } from '../services/auditService';

const router = Router();

router.use(requireAuth);

const CAN_MANAGE_QUESTIONS = ['super_admin', 'institution_admin', 'question_setter'] as const;

/**
 * GET /api/questions
 * Optional query params: topic_id, difficulty, question_type, search
 * Any authenticated role may list (admins/setters manage, trustees/others
 * may need to view papers' underlying questions later).
 */
router.get('/', async (req, res) => {
  const { topic_id, difficulty, question_type, search } = req.query as Record<string, string>;

  let query = supabaseAdmin
    .from('questions')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  if (topic_id) query = query.eq('topic_id', topic_id);
  if (difficulty) query = query.eq('difficulty', difficulty);
  if (question_type) query = query.eq('question_type', question_type);
  if (search) query = query.ilike('question_text', `%${search}%`);

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });

  res.json({ questions: data });
});

/**
 * GET /api/questions/:id/history — version history for one question.
 */
router.get('/:id/history', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('question_history')
    .select('*')
    .eq('question_id', req.params.id)
    .order('version', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ history: data });
});

/**
 * POST /api/questions — create a question.
 * Blocks creation if an active question with the same normalized content
 * hash already exists under the same topic (duplicate prevention).
 */
router.post('/', requireRole(...CAN_MANAGE_QUESTIONS), async (req: AuthedRequest, res) => {
  const {
    topic_id,
    question_text,
    question_type = 'mcq',
    difficulty = 'medium',
    options = null,
    correct_answer = null,
    marks = 1,
  } = req.body ?? {};

  if (!topic_id || !question_text) {
    return res.status(400).json({ error: 'topic_id and question_text are required' });
  }

  const contentHash = hashQuestionText(question_text);

  const { data: dupes, error: dupError } = await supabaseAdmin
    .from('questions')
    .select('id, question_text')
    .eq('topic_id', topic_id)
    .eq('content_hash', contentHash)
    .eq('is_active', true);

  if (dupError) return res.status(500).json({ error: dupError.message });
  if (dupes && dupes.length > 0) {
    return res.status(409).json({
      error: 'A duplicate question already exists in this topic',
      duplicate_of: dupes[0].id,
    });
  }

  const { data, error } = await supabaseAdmin
    .from('questions')
    .insert({
      topic_id,
      question_text,
      question_type,
      difficulty,
      options,
      correct_answer,
      marks,
      created_by: req.profile!.id,
      content_hash: contentHash,
      version: 1,
    })
    .select()
    .single();

  if (error) return res.status(400).json({ error: error.message });

  await logAudit({
    actorId: req.profile!.id,
    action: 'question.created',
    entityType: 'question',
    entityId: data.id,
    metadata: { topic_id },
  });

  res.status(201).json({ question: data });
});

/**
 * PUT /api/questions/:id — edit a question.
 * Archives the current version into question_history, bumps version,
 * and recomputes the content hash. Duplicate-checked against other
 * active questions in the same topic (excluding itself).
 */
router.put('/:id', requireRole(...CAN_MANAGE_QUESTIONS), async (req: AuthedRequest, res) => {
  const { id } = req.params;

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('questions')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !existing) {
    return res.status(404).json({ error: 'Question not found' });
  }

  const {
    question_text = existing.question_text,
    question_type = existing.question_type,
    difficulty = existing.difficulty,
    options = existing.options,
    correct_answer = existing.correct_answer,
    marks = existing.marks,
  } = req.body ?? {};

  const newHash = hashQuestionText(question_text);

  if (newHash !== existing.content_hash) {
    const { data: dupes, error: dupError } = await supabaseAdmin
      .from('questions')
      .select('id')
      .eq('topic_id', existing.topic_id)
      .eq('content_hash', newHash)
      .eq('is_active', true)
      .neq('id', id);

    if (dupError) return res.status(500).json({ error: dupError.message });
    if (dupes && dupes.length > 0) {
      return res.status(409).json({
        error: 'A duplicate question already exists in this topic',
        duplicate_of: dupes[0].id,
      });
    }
  }

  // Archive the pre-edit version before overwriting.
  await supabaseAdmin.from('question_history').insert({
    question_id: id,
    version: existing.version,
    question_text: existing.question_text,
    options: existing.options,
    correct_answer: existing.correct_answer,
    edited_by: req.profile!.id,
  });

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('questions')
    .update({
      question_text,
      question_type,
      difficulty,
      options,
      correct_answer,
      marks,
      content_hash: newHash,
      version: existing.version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();

  if (updateError) return res.status(400).json({ error: updateError.message });

  await logAudit({
    actorId: req.profile!.id,
    action: 'question.updated',
    entityType: 'question',
    entityId: id,
    metadata: { previous_version: existing.version, new_version: updated.version },
  });

  res.json({ question: updated });
});

/**
 * DELETE /api/questions/:id — soft delete (is_active = false).
 * Keeps history and referential integrity for any paper that already
 * references this question.
 */
router.delete('/:id', requireRole(...CAN_MANAGE_QUESTIONS), async (req: AuthedRequest, res) => {
  const { id } = req.params;

  const { data, error } = await supabaseAdmin
    .from('questions')
    .update({ is_active: false })
    .eq('id', id)
    .select()
    .single();

  if (error) return res.status(400).json({ error: error.message });

  await logAudit({
    actorId: req.profile!.id,
    action: 'question.deleted',
    entityType: 'question',
    entityId: id,
  });

  res.json({ question: data });
});

export default router;
