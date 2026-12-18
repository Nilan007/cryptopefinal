import { adapters } from './chains';
import { pool } from './lib/db';
import { logger } from './lib/logger';
import { scanBitcoin, scanBsc, scanSolana, scanTron } from './workers/deposits';
import { runSweeps } from './workers/sweeper';
import { runWithdrawals } from './workers/withdrawals';

/**
 * Background worker: deposit scanners, withdrawal processor, sweeper.
 * Exactly ONE worker may run (enforced by a Postgres advisory lock) because the hot wallet
 * signs sequentially (EVM nonces, UTXO selection).
 */

const LOCK_ID = 727274; // arbitrary constant

let stopping = false;

function loop(name: string, intervalMs: number, fn: () => Promise<void>) {
  const run = async () => {
    while (!stopping) {
      const started = Date.now();
      try {
        await fn();
      } catch (err) {
        logger.error({ err, job: name }, 'job failed');
      }
      const wait = Math.max(0, intervalMs - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
    }
  };
  void run();
}

async function main() {
  adapters();
  const client = await pool.connect();
  const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_ID]);
  if (!rows[0].ok) {
    logger.fatal('Another worker is already running. Exiting.');
    process.exit(1);
  }
  logger.info('worker started (holding advisory lock)');

  loop('scan:BSC', 3_000, scanBsc);
  loop('scan:TRON', 3_000, scanTron);
  loop('scan:SOL', 10_000, scanSolana);
  loop('scan:BTC', 60_000, scanBitcoin);
  loop('withdrawals', 5_000, runWithdrawals);
  loop('sweeps', 30_000, runSweeps);

  const shutdown = async () => {
    stopping = true;
    logger.info('worker stopping');
    setTimeout(() => {
      client.release();
      process.exit(0);
    }, 3000);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, 'worker crashed');
  process.exit(1);
});
