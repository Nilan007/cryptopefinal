import { q } from './db';
import { logger } from './logger';

export async function audit(userId: string | null, action: string, ip: string | null, meta: Record<string, unknown> = {}) {
  try {
    await q('INSERT INTO audit_log (user_id, action, ip, meta) VALUES ($1,$2,$3,$4)', [userId, action, ip, JSON.stringify(meta)]);
  } catch (err) {
    logger.error({ err }, 'audit log write failed');
  }
}
