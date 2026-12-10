import { Response, NextFunction } from 'express';
import { AuthedRequest } from './auth';
import { UserRole } from '../types/roles';

/**
 * Must run AFTER requireAuth. Allows the request through only if the
 * authenticated user's profile.role is in the allowed list.
 */
export function requireRole(...allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    if (!allowed.includes(req.profile.role)) {
      return res.status(403).json({
        error: `Role '${req.profile.role}' is not permitted to access this resource`,
      });
    }
    next();
  };
}
