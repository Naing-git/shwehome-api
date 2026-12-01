import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

export type AppPrisma = PrismaClient;

export function resolveSqliteFilePath(databaseUrl: string): string | null {
  if (databaseUrl === ':memory:' || databaseUrl.startsWith('file::memory:')) {
    return null;
  }
  const withoutPrefix = databaseUrl.startsWith('file:')
    ? databaseUrl.slice('file:'.length)
    : databaseUrl;
  return path.resolve(withoutPrefix);
}

export function normalizeSqliteUrl(databaseUrl: string): string {
  if (databaseUrl === ':memory:' || databaseUrl.startsWith('file::memory:')) {
    return ':memory:';
  }
  const resolved = resolveSqliteFilePath(databaseUrl)!;
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  return `file:${resolved}`;
}

export function applyMigrationsSql(databaseUrl: string = env.DATABASE_URL): void {
  const filePath = resolveSqliteFilePath(databaseUrl);
  if (!filePath) {
    throw new Error('applyMigrationsSql requires a file-backed SQLite database URL');
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const migrationsDir = path.resolve(process.cwd(), 'prisma/migrations');
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Prisma migrations directory not found at ${migrationsDir}`);
  }

  const migrationFolders = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const sqlite = new Database(filePath);
  try {
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    for (const folder of migrationFolders) {
      const sqlFile = path.join(migrationsDir, folder, 'migration.sql');
      if (fs.existsSync(sqlFile)) {
        const sql = fs.readFileSync(sqlFile, 'utf8');
        sqlite.exec(sql);
      }
    }
  } finally {
    sqlite.close();
  }
}

export function createPrisma(databaseUrl: string = env.DATABASE_URL): PrismaClient {
  const url = normalizeSqliteUrl(databaseUrl);
  const adapter = new PrismaBetterSqlite3({ url });
  return new PrismaClient({ adapter });
}
