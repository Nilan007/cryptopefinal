import Fastify, { FastifyBaseLogger } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { config } from './config';
import { AppError } from './lib/errors';
import { logger } from './lib/logger';
import { isRedisReady, rawRedisClient } from './lib/redis';
import { registerRoutes } from './routes';
import { adapters } from './chains';

const ALLOWED_ORIGINS = new Set([
  'https://cryptopefinal.onrender.com',
  'https://cryptopefinal-web.onrender.com',
  'capacitor://localhost',
  'http://localhost',
]);

export async function buildServer() {
  const app = Fastify({ loggerInstance: logger as unknown as FastifyBaseLogger, trustProxy: true, bodyLimit: 32 * 1024 });

  // Enforce HTTPS everywhere in production (behind Render's TLS reverse proxy)
  if (config.NODE_ENV === 'production') {
    app.addHook('onRequest', async (req, reply) => {
      if (req.url === '/health') return;
      const proto = req.headers['x-forwarded-proto'];
      if (proto === 'http' && req.headers.host) {
        return reply.code(301).redirect(`https://${req.headers.host}${req.url}`);
      }
    });
  }

  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    noSniff: true,
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      // Allow native mobile apps (no Origin header), exact trusted production origins, and local dev
      if (
        !origin ||
        ALLOWED_ORIGINS.has(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        cb(null, true);
        return;
      }
      cb(new Error('Origin not allowed by CORS'), false);
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    skipOnError: true,
    ...(isRedisReady() && rawRedisClient ? { redis: rawRedisClient } : {}),
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) return reply.code(err.status).send({ error: err.code, message: err.message });
    if (err instanceof ZodError) return reply.code(400).send({ error: 'VALIDATION', message: err.issues[0]?.message ?? 'Invalid request' });
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode === 429) return reply.code(429).send({ error: 'RATE_LIMITED', message: 'Too many requests' });
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ error: 'BAD_REQUEST', message: e.message });
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'INTERNAL', message: 'Something went wrong. Please try again.' });
  });

  await registerRoutes(app);
  return app;
}

if (require.main === module) {
  (async () => {
    adapters(); // fail fast on bad chain config / mnemonic
    const app = await buildServer();
    await app.listen({ port: config.PORT, host: config.HOST });
    const shutdown = async () => {
      await app.close();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })().catch((err) => {
    logger.fatal({ err }, 'server failed to start');
    process.exit(1);
  });
}
