import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { eq } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import { users, type UserRow } from '../db/schema.js';
import { AppError } from '../utils/errors.js';
import { getRequestLang, tApi } from '../utils/i18n.js';
import { verifyAuthToken } from '../utils/jwt.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: UserRow;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token.trim();
}

export function createAuthMiddleware(db: AppDb): {
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
} {
  const requireAuth: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    const lang = getRequestLang(req);
    const token = extractBearerToken(req);
    if (!token) {
      next(new AppError(401, 'UNAUTHORIZED', tApi(lang, 'authRequired')));
      return;
    }

    try {
      const payload = verifyAuthToken(token);
      const user = db.select().from(users).where(eq(users.id, payload.sub)).get();
      if (!user) {
        next(new AppError(401, 'UNAUTHORIZED', tApi(lang, 'accountDeleted')));
        return;
      }
      req.authUser = user;
      next();
    } catch {
      next(new AppError(401, 'UNAUTHORIZED', tApi(lang, 'invalidToken')));
    }
  };

  const optionalAuth: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      next();
      return;
    }

    try {
      const payload = verifyAuthToken(token);
      const user = db.select().from(users).where(eq(users.id, payload.sub)).get();
      if (user) {
        req.authUser = user;
      }
    } catch {
      // Ignore invalid token for optional auth routes
    }
    next();
  };

  return { requireAuth, optionalAuth };
}
