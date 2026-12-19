import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface DbClient {
  dialect: 'postgres' | 'sqlite';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  close(): Promise<void>;
}

let dbInstance: DbClient | null = null;

function convertPlaceholdersToQuestionMarks(sql: string): string {
  return sql.replace(/\$\d+/g, '?');
}

function convertPlaceholdersToDollar(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export async function getDb(): Promise<DbClient> {
  if (dbInstance) return dbInstance;

  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

  if (env.databaseUrl) {
    const pool = new Pool({ connectionString: env.databaseUrl });
    await pool.query(schemaSql);

    dbInstance = {
      dialect: 'postgres',
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
        const res = await pool.query(convertPlaceholdersToDollar(sql), params);
        return res.rows as T[];
      },
      async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
        const res = await pool.query(convertPlaceholdersToDollar(sql), params);
        return (res.rows[0] as T) ?? undefined;
      },
      async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
        const res = await pool.query(convertPlaceholdersToDollar(sql), params);
        return { changes: res.rowCount ?? 0 };
      },
      async close(): Promise<void> {
        await pool.end();
        dbInstance = null;
      },
    };
    return dbInstance;
  }

  // Local persistent SQLite (Node 24 built-in node:sqlite)
  const dir = path.dirname(env.dbPath);
  fs.mkdirSync(dir, { recursive: true });
  const sqlite = new DatabaseSync(env.dbPath);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec(schemaSql);

  dbInstance = {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = sqlite.prepare(convertPlaceholdersToQuestionMarks(sql));
      return stmt.all(...(params as never[])) as T[];
    },
    async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const stmt = sqlite.prepare(convertPlaceholdersToQuestionMarks(sql));
      return (stmt.get(...(params as never[])) as T) ?? undefined;
    },
    async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const stmt = sqlite.prepare(convertPlaceholdersToQuestionMarks(sql));
      const info = stmt.run(...(params as never[]));
      return { changes: Number(info.changes ?? 0) };
    },
    async close(): Promise<void> {
      sqlite.close();
      dbInstance = null;
    },
  };

  return dbInstance;
}
