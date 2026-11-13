import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { HttpError } from '../lib/httpError';

export type Role = 'USER' | 'ADMIN';

export interface AuthUser {
  id: string;
  role: Role;
}

function isRole(value: unknown): value is Role {
  return value === 'USER' || value === 'ADMIN';
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthUser;
  }
}

export function signToken(user: { id: string; role: string }): string {
  if (!isRole(user.role)) throw new Error('Invalid user role');
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function readToken(req: Request): AuthUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET) as jwt.JwtPayload;
    if (!payload.sub || !isRole(payload.role)) return null;
    return { id: String(payload.sub), role: payload.role };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const auth = readToken(req);
  if (!auth) return next(new HttpError('UNAUTHORIZED', 'Please log in to continue'));
  req.auth = auth;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const auth = readToken(req);
  if (auth) req.auth = auth;
  next();
}

export const requireRole =
  (role: Role) => (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new HttpError('UNAUTHORIZED', 'Please log in to continue'));
    if (req.auth.role !== role) return next(new HttpError('FORBIDDEN', 'You do not have access to this resource'));
    next();
  };
