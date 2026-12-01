import path from 'node:path';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createDb } from './db/index.js';

const { db, sqlite } = createDb(env.DATABASE_URL);
const uploadsDir = path.resolve(process.cwd(), 'uploads');
const app = createApp({ db, sqlite, uploadsDir });

app.listen(env.PORT, env.HOST, () => {
  console.log(`ShweHome API listening at http://${env.HOST}:${env.PORT}`);
});
