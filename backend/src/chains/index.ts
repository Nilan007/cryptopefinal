import { Asset, Chain } from '../lib/assets';
import { BitcoinAdapter } from './bitcoin';
import { BscAdapter } from './bsc';
import { SolanaAdapter } from './solana';
import { TronAdapter } from './tron';
import { ChainAdapter } from './types';

let _adapters: { BTC: BitcoinAdapter; BSC: BscAdapter; SOL: SolanaAdapter; TRON: TronAdapter } | null = null;

export function adapters() {
  if (!_adapters) {
    _adapters = { BTC: new BitcoinAdapter(), BSC: new BscAdapter(), SOL: new SolanaAdapter(), TRON: new TronAdapter() };
  }
  return _adapters;
}

export function adapter(chain: Chain): ChainAdapter {
  return adapters()[chain];
}

/** Guess which chain(s) an address belongs to. BSC/TRON/BTC/SOL formats don't overlap. */
export function detectChains(address: string): Chain[] {
  const a = adapters();
  const out: Chain[] = [];
  if (a.BSC.isValidAddress(address)) out.push('BSC');
  if (a.TRON.isValidAddress(address)) out.push('TRON');
  if (a.BTC.isValidAddress(address)) out.push('BTC');
  if (!out.length && a.SOL.isValidAddress(address)) out.push('SOL');
  return out;
}

/** Native coin of a chain (used for gas) */
export const NATIVE: Record<Chain, Asset | 'TRX'> = { BTC: 'BTC', BSC: 'BNB', SOL: 'SOL', TRON: 'TRX' };
