import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';

const router = Router();

router.use(requireAuth);

/**
 * GET /api/subjects — list all subjects with their topics nested.
 * Any authenticated role may read (needed by question setters, admins,
 * and the paper-generation flow).
 */
router.get('/', async (_req, res) => {
  const { data: subjects, error: subError } = await supabaseAdmin
    .from('subjects')
    .select('*')
    .order('name');

  if (subError) {
    return res.status(500).json({ error: subError.message });
  }

  const { data: topics, error: topicError } = await supabaseAdmin
    .from('topics')
    .select('*')
    .order('name');

  if (topicError) {
    return res.status(500).json({ error: topicError.message });
  }

  const withTopics = (subjects ?? []).map((s) => ({
    ...s,
    topics: (topics ?? []).filter((t) => t.subject_id === s.id),
  }));

  res.json({ subjects: withTopics });
});

/**
 * POST /api/subjects — create a subject. Admin-only.
 */
router.post('/', requireRole('super_admin', 'institution_admin'), async (req, res) => {
  const { name } = req.body ?? {};
  if (!name || typeof name !== 'string') {
    return res.status(400).json({ error: 'name is required' });
  }

  const { data, error } = await supabaseAdmin
    .from('subjects')
    .insert({ name })
    .select()
    .single();

  if (error) {
    return res.status(400).json({ error: error.message });
  }
  res.status(201).json({ subject: data });
});

/**
 * POST /api/subjects/:subjectId/topics — create a topic under a subject.
 */
router.post(
  '/:subjectId/topics',
  requireRole('super_admin', 'institution_admin'),
  async (req, res) => {
    const { subjectId } = req.params;
    const { name } = req.body ?? {};
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'name is required' });
    }

    const { data, error } = await supabaseAdmin
      .from('topics')
      .insert({ subject_id: subjectId, name })
      .select()
      .single();

    if (error) {
      return res.status(400).json({ error: error.message });
    }
    res.status(201).json({ topic: data });
  }
);

export default router;
