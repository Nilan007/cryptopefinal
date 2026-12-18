import { randomUUID } from 'crypto';
import { PoolClient } from 'pg';
import { Asset } from './lib/assets';
import { badRequest } from './lib/errors';

/**
 * Double-entry ledger.
 *
 * `balances` holds the current spendable state and is always updated under a row lock
 * (SELECT ... FOR UPDATE) inside the caller's DB transaction. `ledger_entries` is the
 * immutable audit trail: every journal sums to zero per asset.
 *
 * All functions MUST be called with a client inside an open transaction (see db.tx()).
 */

type Entry = { account: string; amount: bigint };

const acct = {
  available: (userId: string) => `user:${userId}:available`,
  locked: (userId: string) => `user:${userId}:locked`,
  external: 'system:external',
  fees: 'system:fees',
};

async function post(c: PoolClient, asset: Asset, transactionId: string | null, entries: Entry[]) {
  const sum = entries.reduce((s, e) => s + e.amount, 0n);
  if (sum !== 0n) throw new Error(`Ledger journal does not balance (${sum})`);
  const journalId = randomUUID();
  for (const e of entries) {
    if (e.amount === 0n) continue;
    await c.query(
      'INSERT INTO ledger_entries (journal_id, transaction_id, account, asset, amount) VALUES ($1,$2,$3,$4,$5)',
      [journalId, transactionId, e.account, asset, e.amount.toString()],
    );
  }
}

async function ensureRow(c: PoolClient, userId: string, asset: Asset) {
  await c.query('INSERT INTO balances (user_id, asset) VALUES ($1,$2) ON CONFLICT DO NOTHING', [userId, asset]);
}

/** Lock balance rows in a deterministic order (prevents deadlocks). Returns map userId -> row. */
async function lockRows(c: PoolClient, asset: Asset, userIds: string[]) {
  const ids = [...new Set(userIds)].sort();
  for (const id of ids) await ensureRow(c, id, asset);
  const res = await c.query<{ user_id: string; available: string; locked: string }>(
    'SELECT user_id, available, locked FROM balances WHERE asset = $1 AND user_id = ANY($2::uuid[]) ORDER BY user_id FOR UPDATE',
    [asset, ids],
  );
  const map = new Map<string, { available: bigint; locked: bigint }>();
  for (const r of res.rows) map.set(r.user_id, { available: BigInt(r.available), locked: BigInt(r.locked) });
  return map;
}

async function setRow(c: PoolClient, userId: string, asset: Asset, available: bigint, locked: bigint) {
  await c.query('UPDATE balances SET available = $3, locked = $4, updated_at = now() WHERE user_id = $1 AND asset = $2', [
    userId,
    asset,
    available.toString(),
    locked.toString(),
  ]);
}

export async function creditDeposit(c: PoolClient, userId: string, asset: Asset, amount: bigint, transactionId: string) {
  if (amount <= 0n) throw new Error('credit amount must be positive');
  const rows = await lockRows(c, asset, [userId]);
  const r = rows.get(userId)!;
  await setRow(c, userId, asset, r.available + amount, r.locked);
  await post(c, asset, transactionId, [
    { account: acct.external, amount: -amount },
    { account: acct.available(userId), amount },
  ]);
}

export async function internalTransfer(
  c: PoolClient,
  fromUserId: string,
  toUserId: string,
  asset: Asset,
  amount: bigint,
  transactionId: string,
) {
  if (amount <= 0n) throw badRequest('INVALID_AMOUNT', 'Amount must be positive');
  if (fromUserId === toUserId) throw badRequest('SELF_TRANSFER', 'Cannot pay yourself');
  const rows = await lockRows(c, asset, [fromUserId, toUserId]);
  const from = rows.get(fromUserId)!;
  const to = rows.get(toUserId)!;
  if (from.available < amount) throw badRequest('INSUFFICIENT_BALANCE', 'Insufficient balance');
  await setRow(c, fromUserId, asset, from.available - amount, from.locked);
  await setRow(c, toUserId, asset, to.available + amount, to.locked);
  await post(c, asset, transactionId, [
    { account: acct.available(fromUserId), amount: -amount },
    { account: acct.available(toUserId), amount },
  ]);
}

/** Move amount+fee from available to locked when a withdrawal is requested. */
export async function holdWithdrawal(c: PoolClient, userId: string, asset: Asset, total: bigint, transactionId: string) {
  const rows = await lockRows(c, asset, [userId]);
  const r = rows.get(userId)!;
  if (r.available < total) throw badRequest('INSUFFICIENT_BALANCE', 'Insufficient balance (including network fee)');
  await setRow(c, userId, asset, r.available - total, r.locked + total);
  await post(c, asset, transactionId, [
    { account: acct.available(userId), amount: -total },
    { account: acct.locked(userId), amount: total },
  ]);
}

/** Withdrawal confirmed on-chain: burn the locked funds out to external + fee account. */
export async function settleWithdrawal(c: PoolClient, userId: string, asset: Asset, amount: bigint, fee: bigint, transactionId: string) {
  const rows = await lockRows(c, asset, [userId]);
  const r = rows.get(userId)!;
  const total = amount + fee;
  if (r.locked < total) throw new Error(`locked balance too low to settle ${transactionId}`);
  await setRow(c, userId, asset, r.available, r.locked - total);
  await post(c, asset, transactionId, [
    { account: acct.locked(userId), amount: -total },
    { account: acct.external, amount },
    { account: acct.fees, amount: fee },
  ]);
}

/** Withdrawal failed (never landed on-chain): return funds to available. */
export async function releaseWithdrawal(c: PoolClient, userId: string, asset: Asset, total: bigint, transactionId: string) {
  const rows = await lockRows(c, asset, [userId]);
  const r = rows.get(userId)!;
  if (r.locked < total) throw new Error(`locked balance too low to release ${transactionId}`);
  await setRow(c, userId, asset, r.available + total, r.locked - total);
  await post(c, asset, transactionId, [
    { account: acct.locked(userId), amount: -total },
    { account: acct.available(userId), amount: total },
  ]);
}
