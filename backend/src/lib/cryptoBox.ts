import crypto from 'crypto';
import { config } from '../config';

const PREFIX = 'enc:v1:';

function getKey(): Buffer {
  // Derive a deterministic 32-byte AES-256 key from ENCRYPTION_KEY (or fallback to JWT_SECRET in dev)
  const raw = config.ENCRYPTION_KEY || config.JWT_SECRET;
  return crypto.createHash('sha256').update(raw).digest();
}

/**
 * Encrypts sensitive PII (ID proof numbers, emails, bank/UPI details) using AES-256-GCM
 * before storing in PostgreSQL / Supabase so raw database dumps cannot expose user data.
 */
export function encryptField(plain: string | null | undefined): string | null {
  if (!plain) return null;
  if (plain.startsWith(PREFIX)) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, enc]).toString('base64');
}

/** Decrypts an AES-256-GCM encrypted database value. */
export function decryptField(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith(PREFIX)) return value; // backward compatible with pre-encryption rows
  try {
    const buf = Buffer.from(value.slice(PREFIX.length), 'base64');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskSecret(val: string | null | undefined): string | null {
  if (!val) return null;
  if (val.length <= 4) return '••••';
  return '••••' + val.slice(-4);
}
