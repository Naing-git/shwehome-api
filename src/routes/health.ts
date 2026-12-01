import { Router } from 'express';
import type Database from 'better-sqlite3';

export function createHealthRouter(sqlite: Database.Database): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const row = sqlite.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    res.json({
      status: 'ok',
      database: row?.ok === 1 ? 'connected' : 'error',
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
