import { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { Profile } from '../types/roles';

export interface AuthedRequest extends Request {
  user?: { id: string; email: string };
  profile?: Profile;
}

/**
 * Verifies the Supabase JWT sent as `Authorization: Bearer <token>`,
 * then loads the matching profiles row (which carries our app role).
 * Rejects if the token is invalid/expired or no profile exists.
 */
export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  const token = header.slice('Bearer '.length);

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }

  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single();

  if (profileError || !profile) {
    return res.status(403).json({ error: 'No profile found for this user' });
  }

  if (!profile.is_active) {
    return res.status(403).json({ error: 'Account is deactivated' });
  }

  req.user = { id: data.user.id, email: data.user.email ?? '' };
  req.profile = profile as Profile;
  next();
}
