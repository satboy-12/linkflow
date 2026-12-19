import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getAdminAuth } from '../config/firebase.js';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, fullName: user.fullName },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const cookieToken = req.cookies?.linkflow_token as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7)
    : undefined;

  const token = cookieToken || bearerToken;
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  // Try Firebase ID Token verification first if Firebase Admin is configured
  const adminAuth = getAdminAuth();
  if (adminAuth && bearerToken) {
    try {
      const decoded = await adminAuth.verifyIdToken(bearerToken);
      req.user = {
        id: decoded.uid,
        email: decoded.email || '',
        fullName: decoded.name || decoded.email || 'User',
      };
      next();
      return;
    } catch {
      // Fall through to JWT verification for local dev/tests
    }
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret) as {
      sub: string;
      email: string;
      fullName: string;
    };
    req.user = {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}
