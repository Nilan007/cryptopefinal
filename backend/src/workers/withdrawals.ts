import { ethers } from 'ethers';
import { adapter, adapters } from '../chains';
import { HOT_INDEX } from '../chains/keys';
import { SignedTx } from '../chains/types';
import { Asset, Chain } from '../lib/assets';
import { q, tx } from '../lib/db';
import { logger } from '../lib/logger';
import { releaseWithdrawal, settleWithdrawal } from '../ledger';

const MAX_SIGN_ATTEMPTS = 20;

interface Row {
  id: string;
  status: string;
  asset: Asset;
  chain: Chain;
  amount: string;
  fee: string;
  from_user_id: string;
  to_address: string;
  tx_hash: string | null;
  raw_tx: string | null;
  attempts: number;
}

/** Can the hot wallet pay this withdrawal (value + gas)? */
async function hotWalletCanPay(r: Row): Promise<string | null> {
  const a = adapters();
  const amount = BigInt(r.amount);
  const hot = adapter(r.chain).hotAddress();
  const bal = await adapter(r.chain).getBalance(hot, r.asset);
  if (bal < amount) return `hot wallet ${r.asset}/${r.chain} balance too low`;
  if (r.chain === 'BSC') {
    const bnb = await a.BSC.getBalance(hot, 'BNB');
    const needGas = 100_000n * (await a.BSC.gasPrice());
    if (bnb < (r.asset === 'BNB' ? amount + needGas : needGas)) return 'hot wallet BNB too low for gas';
  }
  if (r.chain === 'TRON') {
    const trx = await a.TRON.getTrxBalance(hot);
    if (trx < 30_000_000n) return 'hot wallet TRX too low for energy';
  }
  if (r.chain === 'SOL' && bal < amount + 10_000n) return 'hot wallet SOL too low for fee';
  return null;
}

async function fail(r: Row, reason: string) {
  await tx(async (c) => {
    const upd = await c.query(
      `UPDATE transactions SET status = 'FAILED', error = $2, updated_at = now() WHERE id = $1 AND status IN ('PENDING','SIGNED','BROADCAST') RETURNING id`,
      [r.id, reason],
    );
    if (!upd.rowCount) return;
    await releaseWithdrawal(c, r.from_user_id, r.asset, BigInt(r.amount) + BigInt(r.fee), r.id);
  });
  logger.warn({ id: r.id, reason }, 'withdrawal failed, funds released');
}

async function complete(r: Row) {
  await tx(async (c) => {
    const upd = await c.query(
      `UPDATE transactions SET status = 'COMPLETED', error = NULL, updated_at = now() WHERE id = $1 AND status = 'BROADCAST' RETURNING id`,
      [r.id],
    );
    if (!upd.rowCount) return;
    await settleWithdrawal(c, r.from_user_id, r.asset, BigInt(r.amount), BigInt(r.fee), r.id);
  });
  logger.info({ id: r.id, tx: r.tx_hash }, 'withdrawal completed');
}

/** 1) PENDING -> sign -> SIGNED (raw saved) -> broadcast -> BROADCAST */
async function processPending() {
  const rows = await q<Row>(
    `SELECT * FROM transactions WHERE type = 'WITHDRAWAL' AND status = 'PENDING' ORDER BY created_at LIMIT 10`,
  );
  for (const r of rows) {
    try {
      const problem = await hotWalletCanPay(r);
      if (problem) {
        await q('UPDATE transactions SET error = $2, updated_at = now() WHERE id = $1', [r.id, `waiting: ${problem}`]);
        logger.error({ id: r.id, problem }, 'ALERT: withdrawal blocked - refill hot wallet');
        continue;
      }
      const ad = adapter(r.chain);
      const signed = await ad.signTransfer(r.asset, r.to_address, BigInt(r.amount), HOT_INDEX);
      // Persist BEFORE broadcasting: if we crash after broadcast we re-broadcast the same tx instead of paying twice.
      const saved = await q(
        `UPDATE transactions SET status = 'SIGNED', tx_hash = $2, raw_tx = $3, attempts = attempts + 1, error = NULL, updated_at = now()
          WHERE id = $1 AND status = 'PENDING' RETURNING id`,
        [r.id, signed.txHash, signed.raw],
      );
      if (!saved.length) continue;
      await ad.broadcast(signed);
      await q(`UPDATE transactions SET status = 'BROADCAST', updated_at = now() WHERE id = $1 AND status = 'SIGNED'`, [r.id]);
      logger.info({ id: r.id, tx: signed.txHash, chain: r.chain }, 'withdrawal broadcast');
    } catch (err: any) {
      logger.error({ err, id: r.id }, 'withdrawal sign/broadcast error');
      const attempts = r.attempts + 1;
      await q('UPDATE transactions SET attempts = $2, error = $3, updated_at = now() WHERE id = $1', [r.id, attempts, String(err?.message ?? err).slice(0, 300)]);
      if (attempts >= MAX_SIGN_ATTEMPTS) {
        const cur = await q<Row>('SELECT * FROM transactions WHERE id = $1', [r.id]);
        if (cur[0]?.status === 'PENDING') await fail(cur[0], 'Could not send. Funds returned to your balance.');
      }
    }
  }
}

/** 2) SIGNED (crashed before/while broadcasting) -> broadcast again */
async function processSigned() {
  const rows = await q<Row>(`SELECT * FROM transactions WHERE type = 'WITHDRAWAL' AND status = 'SIGNED' ORDER BY created_at LIMIT 20`);
  for (const r of rows) {
    const signed: SignedTx = { txHash: r.tx_hash!, raw: r.raw_tx! };
    const ad = adapter(r.chain);
    try {
      await ad.broadcast(signed);
      await q(`UPDATE transactions SET status = 'BROADCAST', updated_at = now() WHERE id = $1 AND status = 'SIGNED'`, [r.id]);
    } catch (err) {
      logger.warn({ err, id: r.id }, 'rebroadcast of SIGNED tx failed');
      const st = await ad.getTxStatus(signed).catch(() => 'pending' as const);
      if (st === 'dropped') await fail(r, 'Network rejected the transfer. Funds returned to your balance.');
      else if (st === 'confirmed' || st === 'failed') {
        await q(`UPDATE transactions SET status = 'BROADCAST', updated_at = now() WHERE id = $1 AND status = 'SIGNED'`, [r.id]);
      }
    }
  }
}

/** 3) BROADCAST -> COMPLETED / FAILED */
async function processBroadcast() {
  const rows = await q<Row>(`SELECT * FROM transactions WHERE type = 'WITHDRAWAL' AND status = 'BROADCAST' ORDER BY updated_at LIMIT 50`);
  for (const r of rows) {
    try {
      const st = await adapter(r.chain).getTxStatus({ txHash: r.tx_hash!, raw: r.raw_tx! });
      if (st === 'confirmed') await complete(r);
      else if (st === 'failed') await fail(r, 'Transfer reverted on-chain. Funds returned to your balance.');
      else if (st === 'dropped') await fail(r, 'Transfer expired before confirmation. Funds returned to your balance.');
    } catch (err) {
      logger.warn({ err, id: r.id }, 'status check failed');
    }
  }
}

export async function runWithdrawals() {
  await processSigned();
  await processPending();
  await processBroadcast();
}

// re-export for tests
export const _internal = { hotWalletCanPay, ethers };
