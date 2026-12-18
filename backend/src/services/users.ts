import { config } from '../config';
import { adapters } from '../chains';
import { CHAINS, Chain } from '../lib/assets';
import { decryptField, encryptField, maskSecret } from '../lib/cryptoBox';
import { one, q } from '../lib/db';
import { badRequest, conflict, notFound } from '../lib/errors';
import { isAdminPhone } from '../lib/fiat';

const RESERVED = new Set(['admin', 'support', 'help', 'cpay', 'root', 'system', 'official', 'security', 'pay', 'wallet', 'team', 'null', 'undefined']);

export const fullPayId = (handle: string) => `${handle}@${config.PAY_ID_DOMAIN}`;

export function parsePayId(input: string): string | null {
  const s = input.trim().toLowerCase();
  const m = s.match(/^([a-z0-9._]{3,20})(?:@([a-z0-9]+))?$/);
  if (!m) return null;
  if (m[2] && m[2] !== config.PAY_ID_DOMAIN) return null;
  return m[1];
}

export async function getProfile(userId: string) {
  const u = await one(
    `SELECT id, phone, pay_id, name, gender, avatar_url, country_code, currency_code, language,
            email_enc, id_proof_type, id_proof_number_enc, kyc_status, status, (pin_hash IS NOT NULL) AS has_pin, created_at
       FROM users WHERE id = $1`,
    [userId],
  );
  if (!u) throw notFound('User not found');
  const email = decryptField(u.email_enc);
  const idProofNum = decryptField(u.id_proof_number_enc);
  return {
    id: u.id,
    phone: u.phone,
    payId: u.pay_id ? fullPayId(u.pay_id) : null,
    name: u.name,
    gender: (u.gender ?? 'male') as 'male' | 'female' | 'other',
    avatarUrl: u.avatar_url ?? null,
    countryCode: u.country_code ?? 'IN',
    currencyCode: u.currency_code ?? 'INR',
    language: u.language ?? 'en',
    email,
    idProofType: u.id_proof_type ?? null,
    idProofMasked: maskSecret(idProofNum),
    kycStatus: u.kyc_status,
    hasPin: u.has_pin,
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
    await q('UPDATE users SET email_enc = $2 WHERE id = $1', [userId, cleanEmail ? encryptField(cleanEmail) : null]);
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

export async function payIdAvailable(input: string) {
  const handle = parsePayId(input);
  if (!handle || RESERVED.has(handle)) return false;
  return !(await one('SELECT 1 FROM users WHERE pay_id = $1', [handle]));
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
  }>(
    `SELECT u.id, u.name, u.pay_id, u.phone, u.country_code,
            COALESCE(array_agg(w.chain::text ORDER BY w.chain) FILTER (WHERE w.chain IS NOT NULL), ARRAY[]::text[]) AS chains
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
