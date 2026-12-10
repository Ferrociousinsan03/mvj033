import { Router } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/notifications/mine
 * Every role gets their own notification inbox.
 */
router.get('/mine', async (req: AuthedRequest, res) => {
  const { data, error } = await supabaseAdmin
    .from('notifications')
    .select('*')
    .eq('recipient_id', req.profile!.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return res.status(500).json({ error: error.message });

  const unreadCount = (data ?? []).filter((n) => !n.is_read).length;
  res.json({ notifications: data, unread_count: unreadCount });
});

/**
 * POST /api/notifications/:id/read
 * Marks one notification as read. Scoped to the requester's own
 * notifications only.
 */
router.post('/:id/read', async (req: AuthedRequest, res) => {
  const { data, error } = await supabaseAdmin
    .from('notifications')
    .update({ is_read: true })
    .eq('id', req.params.id)
    .eq('recipient_id', req.profile!.id)
    .select()
    .single();

  if (error || !data) return res.status(404).json({ error: 'Notification not found' });
  res.json({ notification: data });
});

/**
 * POST /api/notifications/read-all
 * Marks every unread notification belonging to the requester as read.
 */
router.post('/read-all', async (req: AuthedRequest, res) => {
  const { error } = await supabaseAdmin
    .from('notifications')
    .update({ is_read: true })
    .eq('recipient_id', req.profile!.id)
    .eq('is_read', false);

  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

export default router;
