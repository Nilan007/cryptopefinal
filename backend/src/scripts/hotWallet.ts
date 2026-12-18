import { adapters } from '../chains';
import { config } from '../config';

/** Prints hot wallet addresses + balances. Fund these on testnet faucets before testing withdrawals. */
async function main() {
  const a = adapters();
  console.log(`Network: ${config.NETWORK}\n`);
  const rows: [string, string, () => Promise<string>][] = [
    ['BTC', a.BTC.hotAddress(), async () => `${await a.BTC.getBalance(a.BTC.hotAddress(), 'BTC')} sat`],
    ['BSC', a.BSC.hotAddress(), async () => `${await a.BSC.getBalance(a.BSC.hotAddress(), 'BNB')} wei BNB, ${await a.BSC.getBalance(a.BSC.hotAddress(), 'USDT')} µUSDT`],
    ['TRON', a.TRON.hotAddress(), async () => `${await a.TRON.getTrxBalance(a.TRON.hotAddress())} sun TRX, ${await a.TRON.getBalance(a.TRON.hotAddress(), 'USDT')} µUSDT`],
    ['SOL', a.SOL.hotAddress(), async () => `${await a.SOL.getBalance(a.SOL.hotAddress(), 'SOL')} lamports`],
  ];
  for (const [chain, addr, bal] of rows) {
    let b = '';
    try {
      b = await bal();
    } catch (e: any) {
      b = `balance unavailable (${e.message})`;
    }
    console.log(`${chain.padEnd(5)} ${addr}\n      ${b}`);
  }
  process.exit(0);
}
main();
