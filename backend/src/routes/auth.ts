import { Router } from 'express';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../lib/supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { logAudit } from '../services/auditService';

const router = Router();

/**
 * POST /api/auth/login
 * Body: { email, password }
 * Returns a Supabase session (access_token etc) + the user's profile.
 *
 * IMPORTANT: signInWithPassword mutates the auth session state of the
 * client instance it's called on. Never call it on the shared
 * `supabaseAdmin` singleton — that would downgrade its service-role
 * authority to this one user's session for every later request made by
 * any other user on the server (a serious cross-request bug). We spin up
 * a short-lived anon-key client for this single sign-in call only, then
 * discard it; all subsequent data access goes through `supabaseAdmin`.
 */
router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  const authClient = createClient(
    process.env.SUPABASE_URL as string,
    process.env.SUPABASE_ANON_KEY as string,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data, error } = await authClient.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.session) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single();

  if (profileError || !profile) {
    return res.status(403).json({ error: 'No profile configured for this account' });
  }

  await logAudit({
    actorId: data.user.id,
    action: 'auth.login',
    entityType: 'user',
    entityId: data.user.id,
  });

  res.json({
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
    },
    profile,
  });
});

/**
 * POST /api/auth/logout
 * Requires auth. Just logs the action — the frontend discards its token.
 * (Supabase access tokens are stateless JWTs; true server-side revocation
 * would need the user's own session, which we don't hold here since the
 * backend uses the service-role client. This records intent for audit.)
 */
router.post('/logout', requireAuth, async (req: AuthedRequest, res) => {
  await logAudit({
    actorId: req.user!.id,
    action: 'auth.logout',
    entityType: 'user',
    entityId: req.user!.id,
  });
  res.json({ ok: true });
});

/**
 * GET /api/auth/me
 * Requires auth. Returns the current user's profile.
 */
router.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  res.json({ profile: req.profile });
});

export default router;
