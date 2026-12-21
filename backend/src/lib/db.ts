import { Pool, PoolClient, QueryResultRow, types } from 'pg';
import { config } from '../config';
import { logger } from './logger';

// Return NUMERIC as string (never JS float) and BIGINT as string
types.setTypeParser(1700, (v) => v);
types.setTypeParser(20, (v) => v);

const needsSsl = /supabase\.(co|com)|sslmode=require/i.test(config.DATABASE_URL);
const cleanUrl = config.DATABASE_URL.replace(/([?&])sslmode=[^&]*(&?)/i, (_, p1, p2) => (p1 === '?' && p2 ? '?' : p2 ? p1 : ''));

export const pool = new Pool({
  connectionString: cleanUrl,
  max: 20,
  idleTimeoutMillis: 30_000,
  ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => {
  logger.warn({ err }, 'pg pool idle client error (auto-recovering)');
});

export type Db = Pool | PoolClient;

export async function q<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  const res = await db.query<T>(sql, params as any[]);
  return res.rows;
}

export async function one<T extends QueryResultRow = any>(sql: string, params: unknown[] = [], db: Db = pool): Promise<T | null> {
  const rows = await q<T>(sql, params, db);
  return rows[0] ?? null;
}

/** Run fn inside a SERIALIZABLE-safe transaction (READ COMMITTED + explicit row locks). */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
