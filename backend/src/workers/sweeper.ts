import { config } from '../config';
import { adapters } from '../chains';
import { HOT_INDEX } from '../chains/keys';
import { SOL_TX_FEE } from '../chains/solana';
import { SignedTx } from '../chains/types';
import { Chain, sweepMin } from '../lib/assets';
import { q } from '../lib/db';
import { logger } from '../lib/logger';
import { redis } from '../lib/redis';

/**
 * Moves funds from user deposit addresses into the hot wallet so withdrawals can be paid
 * from one place. User balances are NOT affected (they live in the ledger).
 * Token sweeps on BSC/TRON first need gas on the deposit address, which is topped up from the hot wallet.
 */

interface Addr {
  id: string;
  chain: Chain;
  address: string;
  hd_index: number;
}

async function record(chain: Chain, kind: string, from: string, to: string, asset: string, amount: bigint, signed: SignedTx) {
  await q('INSERT INTO sweeps (chain, kind, from_address, to_address, asset, amount, tx_hash) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
    chain,
    kind,
    from,
    to,
    asset,
    amount.toString(),
    signed.txHash,
  ]);
  logger.info({ chain, kind, asset, amount: amount.toString(), tx: signed.txHash }, 'sweep tx sent');
}

async function done(a: Addr) {
  await q('UPDATE deposit_addresses SET needs_sweep = false WHERE id = $1', [a.id]);
}

/** Lock an address for 10 minutes after we send anything, so we don't act on stale balances. */
async function lock(a: Addr) {
  await redis.set(`sweep:lock:${a.address}`, '1', 'EX', 600);
}

async function sweepBsc(a: Addr) {
  const bsc = adapters().BSC;
  const hot = bsc.hotAddress();
  const gasPrice = await bsc.gasPrice();
  const usdt = await bsc.getBalance(a.address, 'USDT');
  const bnb = await bsc.getBalance(a.address, 'BNB');
  const tokenGas = 80_000n * gasPrice;

  if (usdt >= sweepMin('USDT')) {
    if (bnb < tokenGas) {
      const topup = tokenGas + tokenGas / 2n - bnb;
      const s = await bsc.signTransfer('BNB', a.address, topup, HOT_INDEX);
      await bsc.broadcast(s);
      await record('BSC', 'GAS_TOPUP', hot, a.address, 'BNB', topup, s);
    } else {
      const s = await bsc.signTransfer('USDT', hot, usdt, a.hd_index);
      await bsc.broadcast(s);
      await record('BSC', 'SWEEP', a.address, hot, 'USDT', usdt, s);
    }
    return lock(a);
  }
  const sendable = bnb - 21_000n * gasPrice;
  if (sendable >= sweepMin('BNB')) {
    const s = await bsc.signTransfer('BNB', hot, sendable, a.hd_index);
    await bsc.broadcast(s);
    await record('BSC', 'SWEEP', a.address, hot, 'BNB', sendable, s);
    return lock(a);
  }
  await done(a);
}

async function sweepTron(a: Addr) {
  const tron = adapters().TRON;
  const hot = tron.hotAddress();
  const usdt = await tron.getBalance(a.address, 'USDT');
  if (usdt < sweepMin('USDT')) return done(a);
  const trx = await tron.getTrxBalance(a.address);
  const need = BigInt(config.TRON_GAS_TOPUP_SUN);
  if (trx < need) {
    // Production tip: rent energy (e.g. via an energy marketplace API) instead of burning TRX - much cheaper.
    const s = await tron.signTrx(a.address, need - trx, HOT_INDEX);
    await tron.broadcast(s);
    await record('TRON', 'GAS_TOPUP', hot, a.address, 'TRX', need - trx, s);
  } else {
    const s = await tron.signTransfer('USDT', hot, usdt, a.hd_index);
    await tron.broadcast(s);
    await record('TRON', 'SWEEP', a.address, hot, 'USDT', usdt, s);
  }
  await lock(a);
}

async function sweepSol(a: Addr) {
  const sol = adapters().SOL;
  const bal = await sol.getBalance(a.address, 'SOL');
  const sendable = bal - SOL_TX_FEE;
  if (sendable < sweepMin('SOL')) return done(a);
  const s = await sol.signTransfer('SOL', sol.hotAddress(), sendable, a.hd_index);
  await sol.broadcast(s);
  await record('SOL', 'SWEEP', a.address, sol.hotAddress(), 'SOL', sendable, s);
  await lock(a);
}

async function sweepBtc(a: Addr) {
  const btc = adapters().BTC;
  const bal = await btc.getBalance(a.address, 'BTC');
  if (bal < sweepMin('BTC')) return done(a);
  const s = await btc.signSweep(a.hd_index);
  await btc.broadcast(s);
  await record('BTC', 'SWEEP', a.address, btc.hotAddress(), 'BTC', bal, s);
  await lock(a);
}

export async function runSweeps() {
  const rows = await q<Addr>('SELECT id, chain, address, hd_index FROM deposit_addresses WHERE needs_sweep ORDER BY chain LIMIT 50');
  for (const a of rows) {
    if (await redis.get(`sweep:lock:${a.address}`)) continue;
    try {
      if (a.chain === 'BSC') await sweepBsc(a);
      else if (a.chain === 'TRON') await sweepTron(a);
      else if (a.chain === 'SOL') await sweepSol(a);
      else if (a.chain === 'BTC') await sweepBtc(a);
    } catch (err) {
      logger.warn({ err, chain: a.chain, address: a.address }, 'sweep failed (will retry)');
      await redis.set(`sweep:lock:${a.address}`, '1', 'EX', 120);
    }
  }
}
