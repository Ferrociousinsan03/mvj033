import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth } from '../middleware/auth';
import { requireRole } from '../middleware/requireRole';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/audit
 * Admin-only. Optional query params: action (substring match), actor_id,
 * entity_type, limit (default 100, max 500).
 */
router.get('/', requireRole('super_admin', 'institution_admin'), async (req, res) => {
  const { action, actor_id, entity_type } = req.query as Record<string, string>;
  const limit = Math.min(Number(req.query.limit) || 100, 500);

  let query = supabaseAdmin
    .from('audit_logs')
    .select('*, profiles(full_name, email, role)')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (action) query = query.ilike('action', `%${action}%`);
  if (actor_id) query = query.eq('actor_id', actor_id);
  if (entity_type) query = query.eq('entity_type', entity_type);

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json({ logs: data });
});

export default router;
