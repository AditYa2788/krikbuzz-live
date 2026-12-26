import type { RequestHandler } from 'express';
import { HttpError } from '../http/errors.js';
import { verifyToken, type Role } from './service.js';

declare global {
  namespace Express {
    interface Request { user?: { id: string; name: string; role: Role } }
  }
}

/** 401 = we do not know who you are. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Please log in first.');
  }
  try {
    req.user = verifyToken(token);
  } catch {
    throw new HttpError(401, 'BAD_TOKEN', 'Your session is invalid or has expired. Please log in again.');
  }
  next();
};

/** 403 = we know who you are, and you may not do this. */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'FORBIDDEN', 'Only admins can do this.');
  next();
};
