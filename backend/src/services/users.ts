import { createHash } from 'crypto';
import { config } from '../config';
import { adapters } from '../chains';
import { CHAINS, Chain } from '../lib/assets';
import { decryptField, encryptField, maskSecret } from '../lib/cryptoBox';
import { one, q, tx } from '../lib/db';
import { badRequest, conflict, notFound } from '../lib/errors';
import { isAdminPhone } from '../lib/fiat';
import { listPayoutMethods } from './payouts';

const emailHash = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

const RESERVED = new Set(['admin', 'support', 'help', 'cpay', 'root', 'system', 'official', 'security', 'pay', 'wallet', 'team', 'null', 'undefined']);

export const fullPayId = (handle: string) => `${handle}@${config.PAY_ID_DOMAIN}`;

export function parsePayId(input: string): string | null {
  const s = input.trim().toLowerCase();
  const m = s.match(/^([a-z0-9._-]{3,30})(?:@([a-z0-9]+))?$/);
  if (!m) return null;
  if (m[2] && m[2] !== config.PAY_ID_DOMAIN) return null;
  return m[1];
}

export async function getProfile(userId: string) {
  const u = await one(
    `SELECT id, phone, pay_id, name, gender, avatar_url, country_code, country_dial_code, currency_code, language,
            email_enc, id_proof_type, id_proof_number_enc, kyc_status, status,
            onboarding_completed, onboarding_step, (pin_hash IS NOT NULL) AS has_pin, created_at
       FROM users WHERE id = $1`,
    [userId],
  );
  if (!u) throw notFound('User not found');
  const email = decryptField(u.email_enc);
  const idProofNum = decryptField(u.id_proof_number_enc);
  const payoutMethods = await listPayoutMethods(userId).catch(() => []);
  const defaultPayout = payoutMethods.find((p) => p.isDefault) ?? payoutMethods[0] ?? null;
  return {
    id: u.id,
    phone: u.phone,
    payId: u.pay_id ? fullPayId(u.pay_id) : null,
    name: u.name,
    gender: (u.gender ?? 'male') as 'male' | 'female' | 'other',
    avatarUrl: u.avatar_url ?? null,
    countryCode: u.country_code ?? 'IN',
    countryDialCode: u.country_dial_code ?? null,
    currencyCode: u.currency_code ?? 'INR',
    language: u.language ?? 'en',
    email,
    idProofType: u.id_proof_type ?? null,
    idProofMasked: maskSecret(idProofNum),
    kycStatus: u.kyc_status,
    hasPin: u.has_pin,
    onboardingCompleted: Boolean(u.onboarding_completed),
    onboardingStep: Number(u.onboarding_step ?? 1),
    defaultPayout,
    payoutMethods,
    isAdmin: isAdminPhone(u.phone),
    createdAt: u.created_at,
  };
}

export async function updateProfile(
  userId: string,
  input: {
    name?: string;
    gender?: string;
    avatarUrl?: string | null;
    countryCode?: string;
    currencyCode?: string;
    language?: string;
    email?: string;
    idProofType?: string;
    idProofNumber?: string;
  },
) {
  if (input.name !== undefined) {
    const clean = input.name.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 60 || !/^[\p{L} .'-]+$/u.test(clean)) throw badRequest('INVALID_NAME', 'Enter your full name');
    await q('UPDATE users SET name = $2 WHERE id = $1', [userId, clean]);
  }
  if (input.gender !== undefined) {
    const g = input.gender.toLowerCase();
    if (!['male', 'female', 'other'].includes(g)) throw badRequest('INVALID_GENDER', 'Gender must be male, female, or other');
    await q('UPDATE users SET gender = $2 WHERE id = $1', [userId, g]);
  }
  if (input.avatarUrl !== undefined) {
    const cleanUrl = input.avatarUrl ? input.avatarUrl.trim().slice(0, 500) : null;
    await q('UPDATE users SET avatar_url = $2 WHERE id = $1', [userId, cleanUrl]);
  }
  if (input.countryCode !== undefined) {
    await q('UPDATE users SET country_code = $2 WHERE id = $1', [userId, input.countryCode.toUpperCase().slice(0, 4)]);
  }
  if (input.currencyCode !== undefined) {
    await q('UPDATE users SET currency_code = $2 WHERE id = $1', [userId, input.currencyCode.toUpperCase().slice(0, 5)]);
  }
  if (input.language !== undefined) {
    await q('UPDATE users SET language = $2 WHERE id = $1', [userId, input.language.toLowerCase().slice(0, 8)]);
  }
  if (input.email !== undefined) {
    const cleanEmail = input.email.trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw badRequest('INVALID_EMAIL', 'Enter a valid email address');
    if (cleanEmail) {
      const h = emailHash(cleanEmail);
      const dup = await one('SELECT id FROM users WHERE email_hash = $1 AND id <> $2', [h, userId]);
      if (dup) throw conflict('EMAIL_TAKEN', 'This email is already registered.');
      await q('UPDATE users SET email_enc = $2, email_hash = $3 WHERE id = $1', [userId, encryptField(cleanEmail), h]);
    } else {
      await q('UPDATE users SET email_enc = NULL, email_hash = NULL WHERE id = $1', [userId]);
    }
  }
  if (input.idProofType !== undefined) {
    await q('UPDATE users SET id_proof_type = $2 WHERE id = $1', [userId, input.idProofType.trim().slice(0, 40) || null]);
  }
  if (input.idProofNumber !== undefined && input.idProofNumber.trim()) {
    await q(
      'UPDATE users SET id_proof_number_enc = $2, kyc_status = CASE WHEN kyc_status = $3 THEN $4 ELSE kyc_status END WHERE id = $1',
      [userId, encryptField(input.idProofNumber.trim().slice(0, 60)), 'NONE', 'PENDING'],
    );
  }
}

export async function claimPayId(userId: string, input: string) {
  const handle = parsePayId(input);
  if (!handle || !/^[a-z0-9]/.test(handle)) {
    throw badRequest('INVALID_PAY_ID', '3-20 characters: letters, numbers, dot or underscore');
  }
  if (RESERVED.has(handle)) throw conflict('PAY_ID_TAKEN', 'This Pay ID is not available');
  const current = await one('SELECT pay_id FROM users WHERE id = $1', [userId]);
  if (current?.pay_id) throw conflict('PAY_ID_SET', 'Pay ID already set');
  try {
    await q('UPDATE users SET pay_id = $2 WHERE id = $1', [userId, handle]);
  } catch (err: any) {
    if (err.code === '23505') throw conflict('PAY_ID_TAKEN', 'This Pay ID is already taken');
    throw err;
  }
  return fullPayId(handle);
}

export async function payIdAvailable(input: string, requesterUserId?: string) {
  const handle = parsePayId(input);
  if (!handle || !/^[a-z0-9]/.test(handle) || RESERVED.has(handle)) return false;
  const reserved = await one<{ user_id: string | null }>('SELECT user_id FROM reserved_upi_ids WHERE lower(handle) = lower($1)', [handle]);
  if (reserved) {
    return Boolean(requesterUserId && reserved.user_id === requesterUserId);
  }
  const existing = await one<{ id: string }>('SELECT id FROM users WHERE lower(pay_id) = lower($1)', [handle]);
  if (existing) {
    return Boolean(requesterUserId && existing.id === requesterUserId);
  }
  return true;
}

export async function checkUpiIdWithSuggestions(input: string, requesterUserId?: string) {
  const handle = parsePayId(input);
  if (!handle || !/^[a-z0-9]/.test(handle)) {
    return { available: false, suggestions: [] as string[] };
  }
  const available = await payIdAvailable(handle, requesterUserId);
  if (available) return { available: true, suggestions: [] as string[] };

  const base = handle.slice(0, 22);
  const candidates = [
    `${base}${Math.floor(10 + Math.random() * 89)}`,
    `${base}_${Math.floor(100 + Math.random() * 899)}`,
    `${base}.pay`,
    `${base}${new Date().getFullYear().toString().slice(-2)}`,
    `${base}_${Math.floor(10 + Math.random() * 89)}`,
  ];
  const suggestions: string[] = [];
  for (const cand of candidates) {
    if (suggestions.length >= 3) break;
    if (await payIdAvailable(cand, requesterUserId)) suggestions.push(cand);
  }
  return { available: false, suggestions };
}

/**
 * Atomically reserves a UPI ID for this user in the permanent `reserved_upi_ids` registry
 * AND updates `users.pay_id`. Once claimed, a handle can NEVER be assigned to anyone else.
 */
export async function reserveUpiId(userId: string, input: string) {
  const handle = parsePayId(input);
  if (!handle || !/^[a-z0-9]/.test(handle)) {
    throw badRequest('INVALID_PAY_ID', '3–30 chars: lowercase letters, numbers, dot, hyphen or underscore');
  }
  if (RESERVED.has(handle)) throw conflict('PAY_ID_TAKEN', 'Unavailable');

  try {
    await tx(async (c) => {
      const existing = await c.query<{ user_id: string | null }>(
        'SELECT user_id FROM reserved_upi_ids WHERE lower(handle) = lower($1) FOR UPDATE',
        [handle],
      );
      if (existing.rows.length > 0) {
        if (existing.rows[0].user_id !== userId) {
          throw conflict('PAY_ID_TAKEN', 'Unavailable');
        }
      } else {
        await c.query('INSERT INTO reserved_upi_ids (handle, user_id) VALUES ($1, $2)', [handle, userId]);
      }
      await c.query('UPDATE users SET pay_id = $2 WHERE id = $1', [userId, handle]);
    });
  } catch (err: any) {
    if (err.code === '23505') throw conflict('PAY_ID_TAKEN', 'Unavailable');
    throw err;
  }
  return { payId: fullPayId(handle), handle };
}

export async function checkEmailAvailable(userId: string, rawEmail: string) {
  const clean = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw badRequest('INVALID_EMAIL', 'Enter a valid email address');
  }
  const dup = await one('SELECT id FROM users WHERE email_hash = $1 AND id <> $2', [emailHash(clean), userId]);
  return { available: !dup };
}

export async function saveOnboardingDraft(
  userId: string,
  input: {
    fullName?: string;
    countryDialCode?: string;
    countryOfResidence?: string;
    currency?: string;
    govIdType?: string;
    govIdNumber?: string;
    email?: string;
    gender?: 'male' | 'female';
    onboardingStep?: number;
    complete?: boolean;
  },
) {
  if (input.fullName !== undefined) {
    const clean = input.fullName.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 50 || !/^[\p{L} .'-]+$/u.test(clean)) {
      throw badRequest('INVALID_NAME', 'Enter a valid full name (2–50 letters)');
    }
    await q('UPDATE users SET name = $2 WHERE id = $1', [userId, clean]);
  }
  if (input.countryDialCode !== undefined) {
    await q('UPDATE users SET country_dial_code = $2 WHERE id = $1', [userId, input.countryDialCode.trim().slice(0, 8)]);
  }
  if (input.countryOfResidence !== undefined) {
    await q('UPDATE users SET country_code = $2 WHERE id = $1', [userId, input.countryOfResidence.toUpperCase().slice(0, 4)]);
  }
  if (input.currency !== undefined) {
    await q('UPDATE users SET currency_code = $2 WHERE id = $1', [userId, input.currency.toUpperCase().slice(0, 5)]);
  }
  if (input.govIdType !== undefined) {
    await q('UPDATE users SET id_proof_type = $2 WHERE id = $1', [userId, input.govIdType.trim().slice(0, 40) || null]);
  }
  if (input.govIdNumber !== undefined && input.govIdNumber.trim()) {
    // Encrypt immediately; never log raw government ID numbers
    await q(
      'UPDATE users SET id_proof_number_enc = $2, kyc_status = CASE WHEN kyc_status = $3 THEN $4 ELSE kyc_status END WHERE id = $1',
      [userId, encryptField(input.govIdNumber.trim().slice(0, 60)), 'NONE', 'PENDING'],
    );
  }
  if (input.email !== undefined) {
    const cleanEmail = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw badRequest('INVALID_EMAIL', 'Enter a valid email address');
    const h = emailHash(cleanEmail);
    const dup = await one('SELECT id FROM users WHERE email_hash = $1 AND id <> $2', [h, userId]);
    if (dup) throw conflict('EMAIL_TAKEN', 'This email is already registered.');
    await q('UPDATE users SET email_enc = $2, email_hash = $3 WHERE id = $1', [userId, encryptField(cleanEmail), h]);
  }
  if (input.gender !== undefined) {
    await q('UPDATE users SET gender = $2 WHERE id = $1', [userId, input.gender]);
  }
  if (input.onboardingStep !== undefined) {
    const step = Math.min(Math.max(Math.round(input.onboardingStep), 1), 10);
    await q('UPDATE users SET onboarding_step = $2 WHERE id = $1', [userId, step]);
  }
  if (input.complete) {
    await q('UPDATE users SET onboarding_completed = true, onboarding_step = 10 WHERE id = $1', [userId]);
  }
  return getProfile(userId);
}

/** List all active CryptoPay users (with optional search by name, Pay ID, or phone) + their linked chains. */
export async function listUsersDirectory(requesterId: string, search?: string) {
  const term = search?.trim() || '';
  const pattern = `%${term}%`;
  const rows = await q<{
    id: string;
    name: string | null;
    pay_id: string | null;
    phone: string;
    country_code: string | null;
    chains: string[] | null;
    wallet_provider: string | null;
  }>(
    `SELECT u.id, u.name, u.pay_id, u.phone, u.country_code,
            COALESCE(array_agg(w.chain::text ORDER BY w.chain) FILTER (WHERE w.chain IS NOT NULL), ARRAY[]::text[]) AS chains,
            MAX(w.wallet_provider) AS wallet_provider
       FROM users u
       LEFT JOIN linked_wallets w ON w.user_id = u.id
      WHERE u.status = 'ACTIVE'
        AND u.id <> $1
        AND u.pay_id IS NOT NULL
        AND ($2 = '' OR u.name ILIKE $3 OR u.pay_id ILIKE $3 OR u.phone ILIKE $3)
      GROUP BY u.id
      ORDER BY u.created_at DESC
      LIMIT 50`,
    [requesterId, term, pattern],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? 'CryptoPe User',
    payId: r.pay_id ? fullPayId(r.pay_id) : null,
    phoneMasked: r.phone.length > 4 ? `${r.phone.slice(0, 3)} ••••• ${r.phone.slice(-4)}` : r.phone,
    countryCode: r.country_code ?? 'IN',
    networks: (Array.isArray(r.chains) ? r.chains : []) as Chain[],
    walletProvider: r.wallet_provider ?? null,
  }));
}

/** Derive (once) and return the user's deposit address on every chain. */
export async function ensureDepositAddresses(userId: string): Promise<Record<Chain, string>> {
  const user = await one<{ hd_index: number }>('SELECT hd_index FROM users WHERE id = $1', [userId]);
  if (!user) throw notFound('User not found');
  if (user.hd_index < 1) throw new Error('hd_index 0 is reserved for the hot wallet');
  const existing = await q<{ chain: Chain; address: string }>('SELECT chain, address FROM deposit_addresses WHERE user_id = $1', [userId]);
  const out = Object.fromEntries(existing.map((r) => [r.chain, r.address])) as Record<Chain, string>;
  const a = adapters();
  for (const chain of CHAINS) {
    if (out[chain]) continue;
    const address = a[chain].addressAt(user.hd_index);
    await q(
      'INSERT INTO deposit_addresses (user_id, chain, address, hd_index) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, chain) DO NOTHING',
      [userId, chain, address, user.hd_index],
    );
    out[chain] = address;
  }
  return out;
}
