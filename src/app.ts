import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import type Database from 'better-sqlite3';
import { env } from './config/env.js';
import type { AppDb } from './db/index.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createListingsRouter } from './routes/listings.js';
import { createLocationsRouter } from './routes/locations.js';
import { createMeRouter } from './routes/me.js';
import { createUploadsRouter } from './routes/uploads.js';
import { AppError, errorHandler } from './utils/errors.js';

export interface CreateAppOptions {
  db: AppDb;
  sqlite: Database.Database;
  uploadsDir?: string;
}

export function createApp({ db, sqlite, uploadsDir }: CreateAppOptions): Express {
  const app = express();
  const resolvedUploadsDir = uploadsDir ?? path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(resolvedUploadsDir, { recursive: true });

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(origin) ||
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:')
        ) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use('/uploads', express.static(resolvedUploadsDir));

  const { requireAuth, optionalAuth } = createAuthMiddleware(db);

  app.use('/api/health', createHealthRouter(sqlite));
  app.use('/api/locations', createLocationsRouter(db));
  app.use('/api/auth', createAuthRouter(db, requireAuth));
  app.use('/api/listings', createListingsRouter(db, requireAuth, optionalAuth));
  app.use('/api/me', createMeRouter(db, requireAuth));
  app.use('/api/uploads', createUploadsRouter(resolvedUploadsDir, requireAuth));

  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'API route not found'));
  });

  app.use(errorHandler);

  return app;
}
