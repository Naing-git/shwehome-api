import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { env } from '../config/env.js';
import { initializeDatabase } from './migrate.js';
import * as schema from './schema.js';

export type AppDb = BetterSQLite3Database<typeof schema>;

export interface DbContext {
  sqlite: Database.Database;
  db: AppDb;
}

export function createDb(databasePath: string = env.DATABASE_URL): DbContext {
  if (databasePath !== ':memory:') {
    const resolved = path.resolve(databasePath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const sqlite = new Database(resolved);
    initializeDatabase(sqlite);
    const db = drizzle(sqlite, { schema });
    return { sqlite, db };
  }

  const sqlite = new Database(':memory:');
  initializeDatabase(sqlite);
  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}
