import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import { config } from '../config';
import { one, q, tx } from '../lib/db';
import { redis } from '../lib/redis';
import { badRequest, forbidden, tooMany, unauthorized } from '../lib/errors';
import { checkTwilioVerifyOtp, isTwilioVerifyEnabled, sendOtpSms, sendTwilioVerifyOtp } from '../lib/sms';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Normalise to E.164. 10-digit Indian numbers get +91. */
export function normalizePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return '+91' + digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return '+' + digits;
  if (/^\+\d{10,15}$/.test(digits)) return digits;
  throw badRequest('INVALID_PHONE', 'Enter a valid mobile number');
}

// ---------------- OTP ----------------

export async function requestOtp(phoneRaw: string, ip: string) {
  const phone = normalizePhone(phoneRaw);

  // max 3 OTPs per phone per 10 minutes, 20 per IP per hour
  const pKey = `otp:rl:phone:${phone}`;
  const iKey = `otp:rl:ip:${ip}`;
  const [pc, ic] = await Promise.all([redis.incr(pKey), redis.incr(iKey)]);
  if (pc === 1) await redis.expire(pKey, 600);
  if (ic === 1) await redis.expire(iKey, 3600);
  if (pc > 3 || ic > 20) throw tooMany('Too many OTP requests. Try again later.');

  if (isTwilioVerifyEnabled()) {
    await redis.del(`otp:tries:${phone}`);
    await sendTwilioVerifyOtp(phone);
    return { phone, expiresIn: 300 };
  }

  const code = config.DEV_FIXED_OTP ?? String(randomInt(100000, 1000000));
  await redis.set(`otp:${phone}`, sha256(`${phone}:${code}`), 'EX', 300);
  await redis.del(`otp:tries:${phone}`);
  await sendOtpSms(phone, code);

  return { phone, expiresIn: 300, ...(config.DEV_EXPOSE_OTP ? { devOtp: code } : {}) };
}

async function checkOtp(phone: string, code: string) {
  const triesKey = `otp:tries:${phone}`;
  const tries = await redis.incr(triesKey);
  if (tries === 1) await redis.expire(triesKey, 300);
  if (tries > 5) {
    await redis.del(`otp:${phone}`);
    throw tooMany('Too many wrong OTP attempts. Request a new code.');
  }
  if (isTwilioVerifyEnabled()) {
    const ok = await checkTwilioVerifyOtp(phone, code);
    if (!ok) throw badRequest('OTP_INVALID', 'Incorrect or expired OTP');
    await redis.del(triesKey);
    return;
  }
  const stored = await redis.get(`otp:${phone}`);
  if (!stored) throw badRequest('OTP_EXPIRED', 'OTP expired. Request a new code.');
  const given = sha256(`${phone}:${code}`);
  if (!timingSafeEqual(Buffer.from(stored), Buffer.from(given))) throw badRequest('OTP_INVALID', 'Incorrect OTP');
  await redis.del(`otp:${phone}`, triesKey);
}

// ---------------- Sessions ----------------

export interface AccessClaims {
  sub: string; // user id
  sid: string; // session id
  did: string; // devices.id
}

function signAccess(claims: AccessClaims) {
  return jwt.sign(claims, config.JWT_SECRET, { expiresIn: config.ACCESS_TOKEN_TTL_SEC, algorithm: 'HS256', issuer: 'cpay' });
}

export function verifyAccess(token: string): AccessClaims {
  try {
    return jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'], issuer: 'cpay' }) as AccessClaims;
  } catch {
    throw unauthorized('Session expired');
  }
}

async function createSession(userId: string, deviceRowId: string) {
  const refreshToken = randomBytes(48).toString('base64url');
  const expires = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86400_000);
  const s = await one<{ id: string }>(
    'INSERT INTO sessions (user_id, device_id, refresh_token_hash, expires_at) VALUES ($1,$2,$3,$4) RETURNING id',
    [userId, deviceRowId, sha256(refreshToken), expires],
  );
  return {
    accessToken: signAccess({ sub: userId, sid: s!.id, did: deviceRowId }),
    refreshToken,
    expiresIn: config.ACCESS_TOKEN_TTL_SEC,
  };
}

export async function verifyOtpAndLogin(phoneRaw: string, code: string, deviceId: string, deviceName: string | undefined) {
  const phone = normalizePhone(phoneRaw);
  if (!/^\d{6}$/.test(code)) throw badRequest('OTP_INVALID', 'Incorrect OTP');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) throw badRequest('INVALID_DEVICE', 'Invalid device id');
  await checkOtp(phone, code);

  const { user, device, isNewUser } = await tx(async (c) => {
    let user = (await c.query('SELECT * FROM users WHERE phone = $1 FOR UPDATE', [phone])).rows[0];
    let isNewUser = false;
    if (!user) {
      user = (await c.query('INSERT INTO users (phone) VALUES ($1) RETURNING *', [phone])).rows[0];
      isNewUser = true;
    }
    let device = (await c.query('SELECT * FROM devices WHERE user_id = $1 AND device_id = $2', [user.id, deviceId])).rows[0];
    if (!device) {
      const existing = (await c.query('SELECT count(*)::int AS n FROM devices WHERE user_id = $1 AND NOT revoked', [user.id])).rows[0].n;
      // First device: trusted immediately. Additional devices: external withdrawals blocked during cooldown.
      const trustedAfter = existing === 0 ? new Date() : new Date(Date.now() + config.NEW_DEVICE_COOLDOWN_HOURS * 3600_000);
      device = (
        await c.query('INSERT INTO devices (user_id, device_id, device_name, trusted_after) VALUES ($1,$2,$3,$4) RETURNING *', [
          user.id,
          deviceId,
          deviceName?.slice(0, 80) ?? null,
          trustedAfter,
        ])
      ).rows[0];
    } else if (device.revoked) {
      throw forbidden('DEVICE_REVOKED', 'This device has been blocked. Contact support.');
    } else {
      await c.query('UPDATE devices SET last_seen_at = now() WHERE id = $1', [device.id]);
    }
    return { user, device, isNewUser };
  });

  if (user.status !== 'ACTIVE') throw forbidden('ACCOUNT_FROZEN', 'Account is frozen. Contact support.');
  const tokens = await createSession(user.id, device.id);
  return { ...tokens, isNewUser, needsSetup: !user.pay_id || !user.pin_hash };
}

export async function refreshSession(refreshToken: string) {
  const row = await one<{ id: string; user_id: string; device_id: string }>(
    `UPDATE sessions SET revoked = true
       WHERE refresh_token_hash = $1 AND NOT revoked AND expires_at > now()
     RETURNING id, user_id, device_id`,
    [sha256(refreshToken)],
  );
  if (!row) throw unauthorized('Session expired. Please log in again.');
  const dev = await one('SELECT revoked FROM devices WHERE id = $1', [row.device_id]);
  if (!dev || dev.revoked) throw unauthorized('Device revoked');
  return createSession(row.user_id, row.device_id);
}

export async function logout(sessionId: string) {
  await q('UPDATE sessions SET revoked = true WHERE id = $1', [sessionId]);
}

export async function sessionIsActive(sessionId: string): Promise<boolean> {
  const cacheKey = `sess:${sessionId}`;
  const cached = await redis.get(cacheKey);
  if (cached) return cached === '1';
  const s = await one<{ ok: boolean }>(
    `SELECT (NOT s.revoked AND NOT d.revoked AND u.status = 'ACTIVE') AS ok
       FROM sessions s JOIN devices d ON d.id = s.device_id JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [sessionId],
  );
  const ok = !!s?.ok;
  await redis.set(cacheKey, ok ? '1' : '0', 'EX', 30);
  return ok;
}

// ---------------- PIN ----------------

export async function setPin(userId: string, pin: string, currentPin?: string, forceReset = false) {
  if (!/^\d{6}$/.test(pin)) throw badRequest('INVALID_PIN', 'PIN must be 6 digits');
  if (/^(\d)\1{5}$/.test(pin) || pin === '123456' || pin === '654321') throw badRequest('WEAK_PIN', 'PIN is too easy to guess');
  const user = await one('SELECT pin_hash FROM users WHERE id = $1', [userId]);
  if (user?.pin_hash && !forceReset) {
    if (!currentPin) throw badRequest('PIN_REQUIRED', 'Current PIN required to change PIN');
    await verifyPin(userId, currentPin);
  }
  await q('UPDATE users SET pin_hash = $2 WHERE id = $1', [userId, await argonHash(pin)]);
  await redis.del(`pin:fail:${userId}`).catch(() => undefined);
}

/** Verify payment PIN. 5 wrong attempts => locked for 1 hour. */
export async function verifyPin(userId: string, pin: string) {
  const lockKey = `pin:fail:${userId}`;
  const fails = Number((await redis.get(lockKey)) ?? 0);
  if (fails >= 5) throw tooMany('PIN locked after too many wrong attempts. Try again in 1 hour.');
  const user = await one('SELECT pin_hash FROM users WHERE id = $1', [userId]);
  if (!user?.pin_hash) throw badRequest('PIN_NOT_SET', 'Set your PIN first');
  const ok = typeof pin === 'string' && /^\d{6}$/.test(pin) && (await argonVerify(user.pin_hash, pin));
  if (!ok) {
    const n = await redis.incr(lockKey);
    if (n === 1) await redis.expire(lockKey, 3600);
    throw badRequest('PIN_INVALID', `Incorrect PIN. ${Math.max(0, 5 - n)} attempts left.`);
  }
  await redis.del(lockKey);
}
