import { Router } from 'express';
import type { AppPrisma } from '../db/index.js';

export function createHealthRouter(prisma: AppPrisma): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
    const ok = Number(rows[0]?.ok ?? 0) === 1;
    res.json({
      status: 'ok',
      database: ok ? 'connected' : 'error',
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
