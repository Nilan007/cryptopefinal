import Redis from 'ioredis';
import { config } from '../config';
import { logger } from './logger';

interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode?: 'EX', ttlSec?: number): Promise<'OK'>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, ttlSec: number): Promise<number>;
}

class MemoryStore implements RedisLike {
  private map = new Map<string, { value: string; expiresAt: number | null }>();

  private read(key: string) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    return this.read(key)?.value ?? null;
  }

  async set(key: string, value: string, mode?: 'EX', ttlSec?: number): Promise<'OK'> {
    const expiresAt = mode === 'EX' && ttlSec ? Date.now() + ttlSec * 1000 : null;
    this.map.set(key, { value, expiresAt });
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0;
    for (const k of keys) {
      if (this.map.delete(k)) n++;
    }
    return n;
  }

  async incr(key: string): Promise<number> {
    const cur = this.read(key);
    const next = (cur ? Number(cur.value) || 0 : 0) + 1;
    this.map.set(key, { value: String(next), expiresAt: cur?.expiresAt ?? null });
    return next;
  }

  async expire(key: string, ttlSec: number): Promise<number> {
    const cur = this.read(key);
    if (!cur) return 0;
    cur.expiresAt = Date.now() + ttlSec * 1000;
    return 1;
  }
}

const mem = new MemoryStore();

const isUsableRedisUrl = (url: string) => {
  if (!url || url.includes('PASTE_YOUR')) return false;
  if (config.NODE_ENV === 'production' && /localhost|127\.0\.0\.1/.test(url)) return false;
  return url.startsWith('redis://') || url.startsWith('rediss://');
};

let client: Redis | null = null;
let clientReady = false;

if (isUsableRedisUrl(config.REDIS_URL)) {
  client = new Redis(config.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    retryStrategy: (times) => (times > 5 ? null : Math.min(times * 500, 3000)),
  });
  client.on('ready', () => {
    clientReady = true;
    logger.info('redis connected');
  });
  client.on('error', (err) => {
    clientReady = false;
    logger.warn({ err: err.message }, 'redis unavailable, using in-memory fallback');
  });
  client.on('close', () => {
    clientReady = false;
  });
} else {
  logger.info('using built-in in-memory cache/rate-limit store');
}

export const rawRedisClient = client;
export const isRedisReady = () => Boolean(client && clientReady);

export const redis: RedisLike = {
  async get(key) {
    if (client && clientReady) {
      try { return await client.get(key); } catch { /* fallback */ }
    }
    return mem.get(key);
  },
  async set(key, value, mode, ttlSec) {
    if (client && clientReady) {
      try {
        if (mode === 'EX' && ttlSec !== undefined) return (await client.set(key, value, 'EX', ttlSec)) as 'OK';
        return (await client.set(key, value)) as 'OK';
      } catch { /* fallback */ }
    }
    return mem.set(key, value, mode, ttlSec);
  },
  async del(...keys) {
    if (client && clientReady) {
      try { return await client.del(...keys); } catch { /* fallback */ }
    }
    return mem.del(...keys);
  },
  async incr(key) {
    if (client && clientReady) {
      try { return await client.incr(key); } catch { /* fallback */ }
    }
    return mem.incr(key);
  },
  async expire(key, ttlSec) {
    if (client && clientReady) {
      try { return await client.expire(key, ttlSec); } catch { /* fallback */ }
    }
    return mem.expire(key, ttlSec);
  },
};
