import path from 'node:path';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createPrisma } from './db/index.js';

const prisma = createPrisma(env.DATABASE_URL);
const uploadsDir = path.resolve(process.cwd(), 'uploads');
const app = createApp({ prisma, uploadsDir });

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`ShweHome API (Prisma 7) listening at http://${env.HOST}:${env.PORT}`);
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
