import { config } from '../config';
import { adapters } from '../chains';
import { DepositEvent } from '../chains/types';
import { Chain } from '../lib/assets';
import { one, q, tx } from '../lib/db';
import { logger } from '../lib/logger';
import { creditDeposit } from '../ledger';

async function watchedAddresses(chain: Chain) {
  return q<{ id: string; user_id: string; address: string; cursor: string | null }>(
    'SELECT id, user_id, address, cursor FROM deposit_addresses WHERE chain = $1',
    [chain],
  );
}

/** Idempotently credit on-chain deposits. Safe to call with the same event many times. */
export async function creditDeposits(events: DepositEvent[]) {
  for (const ev of events) {
    const owner = await one<{ user_id: string }>('SELECT user_id FROM deposit_addresses WHERE chain = $1 AND address = $2', [ev.chain, ev.address]);
    if (!owner) continue;
    await tx(async (c) => {
      const ins = await c.query(
        `INSERT INTO deposits (chain, tx_hash, output_index, address, user_id, asset, amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (chain, tx_hash, output_index) DO NOTHING RETURNING id`,
        [ev.chain, ev.txHash, ev.outputIndex, ev.address, owner.user_id, ev.asset, ev.amount.toString()],
      );
      if (!ins.rowCount) return; // already credited
      const t = await c.query(
        `INSERT INTO transactions (type, status, asset, chain, amount, to_user_id, to_address, tx_hash)
         VALUES ('DEPOSIT','COMPLETED',$1,$2,$3,$4,$5,$6) RETURNING id`,
        [ev.asset, ev.chain, ev.amount.toString(), owner.user_id, ev.address, ev.txHash],
      );
      await creditDeposit(c, owner.user_id, ev.asset, ev.amount, t.rows[0].id);
      await c.query('UPDATE deposits SET transaction_id = $1 WHERE id = $2', [t.rows[0].id, ins.rows[0].id]);
      await c.query('UPDATE deposit_addresses SET needs_sweep = true WHERE chain = $1 AND address = $2', [ev.chain, ev.address]);
      logger.info({ chain: ev.chain, asset: ev.asset, amount: ev.amount.toString(), tx: ev.txHash }, 'deposit credited');
    });
  }
}

async function getCursor(chain: Chain): Promise<number | null> {
  const r = await one<{ last_block: string }>('SELECT last_block FROM chain_cursors WHERE chain = $1', [chain]);
  return r ? Number(r.last_block) : null;
}

async function setCursor(chain: Chain, block: number) {
  await q(
    `INSERT INTO chain_cursors (chain, last_block) VALUES ($1,$2)
     ON CONFLICT (chain) DO UPDATE SET last_block = EXCLUDED.last_block, updated_at = now()`,
    [chain, block],
  );
}

export async function scanBsc() {
  const bsc = adapters().BSC;
  const head = await bsc.safeHead();
  let cursor = await getCursor('BSC');
  if (cursor === null) {
    cursor = (config.BSC_START_BLOCK ?? head) - 1;
    await setCursor('BSC', cursor);
  }
  if (cursor >= head) return;
  const to = Math.min(cursor + 20, head);
  const watched = new Set((await watchedAddresses('BSC')).map((a) => a.address.toLowerCase()));
  const events = await bsc.scan(cursor + 1, to, watched);
  await creditDeposits(events);
  await setCursor('BSC', to);
}

export async function scanTron() {
  const tron = adapters().TRON;
  const head = await tron.solidHead();
  let cursor = await getCursor('TRON');
  if (cursor === null) {
    cursor = (config.TRON_START_BLOCK ?? head) - 1;
    await setCursor('TRON', cursor);
  }
  if (cursor >= head) return;
  const to = Math.min(cursor + 100, head);
  const watched = new Map<string, string>();
  for (const a of await watchedAddresses('TRON')) watched.set(tron.toHex(a.address), a.address);
  const events = await tron.scan(cursor + 1, to, watched);
  await creditDeposits(events);
  await setCursor('TRON', to);
}

export async function scanSolana() {
  const sol = adapters().SOL;
  for (const a of await watchedAddresses('SOL')) {
    try {
      const { deposits, cursor } = await sol.scanAddress(a.address, a.cursor);
      await creditDeposits(deposits);
      if (cursor !== a.cursor) await q('UPDATE deposit_addresses SET cursor = $2 WHERE id = $1', [a.id, cursor]);
    } catch (err) {
      logger.warn({ err, address: a.address }, 'SOL scan failed for address');
    }
  }
}

export async function scanBitcoin() {
  const btc = adapters().BTC;
  const tip = await btc.tipHeight();
  for (const a of await watchedAddresses('BTC')) {
    try {
      await creditDeposits(await btc.scanAddress(a.address, tip));
    } catch (err) {
      logger.warn({ err, address: a.address }, 'BTC scan failed for address');
    }
  }
}
