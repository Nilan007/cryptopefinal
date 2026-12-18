import { config } from '../config';
import { badRequest } from './errors';

export type Asset = 'BTC' | 'BNB' | 'SOL' | 'USDT';
export type Chain = 'BTC' | 'BSC' | 'SOL' | 'TRON';

export const ASSETS: Asset[] = ['BTC', 'BNB', 'SOL', 'USDT'];
export const CHAINS: Chain[] = ['BTC', 'BSC', 'SOL', 'TRON'];

/** Decimals of the INTERNAL ledger unit */
export const DECIMALS: Record<Asset, number> = { BTC: 8, BNB: 18, SOL: 9, USDT: 6 };

/** Which chains can carry which asset */
export const ASSET_CHAINS: Record<Asset, Chain[]> = {
  BTC: ['BTC'],
  BNB: ['BSC'],
  SOL: ['SOL'],
  USDT: ['TRON', 'BSC'],
};

export const ASSET_META: Record<Asset, { name: string; coingeckoId: string }> = {
  BTC: { name: 'Bitcoin', coingeckoId: 'bitcoin' },
  BNB: { name: 'BNB', coingeckoId: 'binancecoin' },
  SOL: { name: 'Solana', coingeckoId: 'solana' },
  USDT: { name: 'Tether USD', coingeckoId: 'tether' },
};

export function isAsset(v: string): v is Asset {
  return (ASSETS as string[]).includes(v);
}
export function isChain(v: string): v is Chain {
  return (CHAINS as string[]).includes(v);
}

/** "12.345" -> base units bigint. Rejects too many decimals, negatives and junk. */
export function toUnits(human: string, decimals: number): bigint {
  const s = human.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw badRequest('INVALID_AMOUNT', 'Invalid amount');
  const [whole, frac = ''] = s.split('.');
  if (frac.length > decimals) throw badRequest('INVALID_AMOUNT', `Max ${decimals} decimal places`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0');
}

export function fromUnits(units: bigint | string, decimals: number): string {
  let v = BigInt(units);
  const neg = v < 0n;
  if (neg) v = -v;
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  const frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}

export const assetUnits = (asset: Asset, human: string) => toUnits(human, DECIMALS[asset]);
export const assetHuman = (asset: Asset, units: bigint | string) => fromUnits(units, DECIMALS[asset]);

/** Fee charged to the user for an external withdrawal, in internal units */
export function withdrawalFee(asset: Asset, chain: Chain): bigint {
  if (asset === 'USDT') return assetUnits('USDT', chain === 'TRON' ? config.FEE_USDT_TRON : config.FEE_USDT_BSC);
  if (asset === 'BTC') return assetUnits('BTC', config.FEE_BTC);
  if (asset === 'BNB') return assetUnits('BNB', config.FEE_BNB);
  return assetUnits('SOL', config.FEE_SOL);
}

export function minWithdrawal(asset: Asset): bigint {
  const m: Record<Asset, string> = {
    BTC: config.MIN_WITHDRAW_BTC,
    BNB: config.MIN_WITHDRAW_BNB,
    SOL: config.MIN_WITHDRAW_SOL,
    USDT: config.MIN_WITHDRAW_USDT,
  };
  return assetUnits(asset, m[asset]);
}

export function dailyLimit(asset: Asset): bigint {
  const m: Record<Asset, string> = {
    BTC: config.DAILY_LIMIT_BTC,
    BNB: config.DAILY_LIMIT_BNB,
    SOL: config.DAILY_LIMIT_SOL,
    USDT: config.DAILY_LIMIT_USDT,
  };
  return assetUnits(asset, m[asset]);
}

export function sweepMin(asset: Asset): bigint {
  const m: Record<Asset, string> = {
    BTC: config.SWEEP_MIN_BTC,
    BNB: config.SWEEP_MIN_BNB,
    SOL: config.SWEEP_MIN_SOL,
    USDT: config.SWEEP_MIN_USDT,
  };
  return assetUnits(asset, m[asset]);
}
