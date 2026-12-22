import { adapter } from '../chains';
import { config } from '../config';
import { ASSETS, ASSET_CHAINS, ASSET_META, Asset, CHAINS, Chain, DECIMALS, assetHuman, isChain } from '../lib/assets';
import { one, q } from '../lib/db';
import { badRequest } from '../lib/errors';
import { getUsdToFiatRates, TOP_25_CURRENCIES } from '../lib/fiat';
import { getMarketTicker } from '../lib/prices';
import { redis } from '../lib/redis';

export type WalletSlot = 1 | 2 | 3 | 4;

export const WALLET_SLOT_THEMES: Record<WalletSlot, 'navy' | 'orange' | 'tether' | 'violet'> = {
  1: 'navy',
  2: 'orange',
  3: 'tether',
  4: 'violet',
};

export interface LinkedWallet {
  walletSlot: WalletSlot;
  chain: Chain;
  address: string;
  walletProvider: string;
  label: string | null;
  updatedAt: string;
}

export function normalizeSlot(slot?: number | string): WalletSlot {
  const n = Number(slot ?? 1);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  throw badRequest('INVALID_WALLET_SLOT', 'Wallet slot must be 1, 2, 3, or 4 (maximum 4 wallets per account).');
}

export async function listLinkedWallets(userId: string): Promise<LinkedWallet[]> {
  const rows = await q<{
    wallet_slot: number;
    chain: Chain;
    address: string;
    wallet_provider: string;
    label: string | null;
    updated_at: string;
  }>(
    'SELECT wallet_slot, chain, address, wallet_provider, label, updated_at FROM linked_wallets WHERE user_id = $1 ORDER BY wallet_slot, chain',
    [userId],
  );
  return rows.map((r) => ({
    walletSlot: (r.wallet_slot === 2 ? 2 : r.wallet_slot === 3 ? 3 : r.wallet_slot === 4 ? 4 : 1) as WalletSlot,
    chain: r.chain,
    address: r.address,
    walletProvider: r.wallet_provider,
    label: r.label,
    updatedAt: r.updated_at,
  }));
}

export async function getLinkedWalletMap(userId: string, walletSlot?: WalletSlot): Promise<Partial<Record<Chain, LinkedWallet>>> {
  const list = await listLinkedWallets(userId);
  const out: Partial<Record<Chain, LinkedWallet>> = {};
  if (walletSlot) {
    for (const w of list) {
      if (w.walletSlot === walletSlot) out[w.chain] = w;
    }
    return out;
  }
  // Prefer lowest slot (Wallet 1 -> Wallet 2 -> Wallet 3) when no explicit slot requested
  for (const w of list) {
    if (!out[w.chain]) out[w.chain] = w;
  }
  return out;
}

export async function linkWallets(
  userId: string,
  wallets: { chain: string; address: string; walletProvider?: string; label?: string; walletSlot?: number }[],
  defaultSlot?: number,
): Promise<LinkedWallet[]> {
  if (!wallets.length) throw badRequest('INVALID_WALLETS', 'Provide at least one wallet address');
  for (const item of wallets) {
    const slot = normalizeSlot(item.walletSlot ?? defaultSlot ?? 1);
    const chain = item.chain.toUpperCase();
    if (!isChain(chain)) throw badRequest('INVALID_CHAIN', `Unsupported chain: ${item.chain}`);
    const rawAddr = item.address.trim();
    const a = adapter(chain);
    if (!a.isValidAddress(rawAddr)) {
      throw badRequest('INVALID_ADDRESS', `Invalid ${chain} wallet address`);
    }
    const normalized = a.normalizeAddress(rawAddr);
    const provider = (item.walletProvider ?? 'walletconnect').trim().slice(0, 40) || 'walletconnect';
    const label = item.label?.trim().slice(0, 60) || null;
    await q(
      `INSERT INTO linked_wallets (user_id, wallet_slot, chain, address, wallet_provider, label, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (user_id, wallet_slot, chain)
       DO UPDATE SET address = EXCLUDED.address, wallet_provider = EXCLUDED.wallet_provider, label = EXCLUDED.label, updated_at = now()`,
      [userId, slot, chain, normalized, provider, label],
    );
  }
  return listLinkedWallets(userId);
}

export async function unlinkWallet(userId: string, chainInput: string, walletSlot?: number): Promise<LinkedWallet[]> {
  const chain = chainInput.toUpperCase();
  if (!isChain(chain)) throw badRequest('INVALID_CHAIN', `Unsupported chain: ${chainInput}`);
  if (walletSlot !== undefined) {
    const slot = normalizeSlot(walletSlot);
    await q('DELETE FROM linked_wallets WHERE user_id = $1 AND wallet_slot = $2 AND chain = $3', [userId, slot, chain]);
  } else {
    await q('DELETE FROM linked_wallets WHERE user_id = $1 AND chain = $2', [userId, chain]);
  }
  return listLinkedWallets(userId);
}

export async function unlinkWalletSlot(userId: string, walletSlot: number): Promise<LinkedWallet[]> {
  const slot = normalizeSlot(walletSlot);
  await q('DELETE FROM linked_wallets WHERE user_id = $1 AND wallet_slot = $2', [userId, slot]);
  return listLinkedWallets(userId);
}

async function safeOnChainBalance(chain: Chain, address: string, asset: Asset): Promise<{ units: bigint; ok: boolean }> {
  const cacheKey = `bal:${chain}:${asset}:${address.toLowerCase()}`;
  const cached = await redis.get(cacheKey).catch(() => null);
  if (cached !== null) {
    try {
      return { units: BigInt(cached), ok: true };
    } catch {
      /* ignore corrupt cache */
    }
  }
  try {
    const units = await Promise.race([
      adapter(chain).getBalance(address, asset),
      new Promise<bigint>((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
    ]);
    await redis.set(cacheKey, units.toString(), 'EX', 12).catch(() => undefined);
    return { units, ok: true };
  } catch {
    return { units: 0n, ok: false };
  }
}

/**
 * Fetches REAL live on-chain balances directly from the blockchain for ALL of the user's linked wallet slots (Wallet 1, 2, 3).
 * Non-custodial: zero server-side custody or ledger balances.
 */
export async function getBalances(userId: string) {
  const [linked, userRow, ticker, fx] = await Promise.all([
    listLinkedWallets(userId),
    one<{ country_code: string; currency_code: string }>('SELECT country_code, currency_code FROM users WHERE id = $1', [userId]),
    getMarketTicker(),
    getUsdToFiatRates(),
  ]);
  const countryCode = userRow?.country_code ?? 'IN';
  const currencyCode = userRow?.currency_code ?? 'INR';
  const currency = TOP_25_CURRENCIES.find((c) => c.code === currencyCode) ?? TOP_25_CURRENCIES[0];
  const tickerByAsset = new Map(ticker.items.map((t) => [t.asset, t]));
  const fxRate = fx[currency.code] ?? currency.fallbackPerUsd;

  // Query every (slot, chain, asset) in parallel
  const queries: Promise<{ slot: WalletSlot; asset: Asset; chain: Chain; units: bigint; ok: boolean }>[] = [];
  for (const w of linked) {
    const assetsOnChain: Asset[] = w.chain === 'BSC' ? ['BNB', 'USDT'] : w.chain === 'TRON' ? ['USDT'] : [w.chain];
    for (const asset of assetsOnChain) {
      queries.push(
        safeOnChainBalance(w.chain, w.address, asset).then((res) => ({
          slot: w.walletSlot,
          asset,
          chain: w.chain,
          units: res.units,
          ok: res.ok,
        })),
      );
    }
  }

  const results = await Promise.all(queries);

  // Aggregate overall balances across all slots
  const totals = new Map<Asset, bigint>();
  const chainBreakdown = new Map<Asset, { network: Chain; balance: string; ok: boolean; walletSlot: WalletSlot }[]>();
  for (const r of results) {
    totals.set(r.asset, (totals.get(r.asset) ?? 0n) + r.units);
    const list = chainBreakdown.get(r.asset) ?? [];
    list.push({ network: r.chain, balance: assetHuman(r.asset, r.units), ok: r.ok, walletSlot: r.slot });
    chainBreakdown.set(r.asset, list);
  }

  const linkedChainsAll = new Set(linked.map((w) => w.chain));
  let totalInr = 0;
  let totalLocal = 0;
  let totalUsdt = 0;

  const assets = ASSETS.map((asset) => {
    const units = totals.get(asset) ?? 0n;
    const human = assetHuman(asset, units);
    const t = tickerByAsset.get(asset);
    const inrPrice = t?.inr ?? 0;
    const usdPrice = t?.usd ?? 0;
    const localPrice = currency.code === 'INR' ? inrPrice : usdPrice * fxRate;
    const inr = Number(human) * inrPrice;
    const local = Number(human) * localPrice;
    totalInr += inr;
    totalLocal += local;
    totalUsdt += Number(human) * usdPrice;
    const supportedChains = ASSET_CHAINS[asset];
    const isLinked = supportedChains.some((c) => linkedChainsAll.has(c));
    return {
      asset,
      name: ASSET_META[asset].name,
      decimals: DECIMALS[asset],
      available: human,
      pending: '0',
      linked: isLinked,
      networks: chainBreakdown.get(asset) ?? [],
      inrPrice,
      inrValue: Math.round(inr * 100) / 100,
      localPrice: Math.round(localPrice * 100) / 100,
      localValue: Math.round(local * 100) / 100,
    };
  });

  // Build per-wallet-slot balance cards (only for slots the user actually linked: Wallet 1..4)
  const slotsPresent = ([1, 2, 3, 4] as WalletSlot[]).filter((s) => linked.some((w) => w.walletSlot === s));
  const walletCards = slotsPresent.map((slot) => {
    const slotWallets = linked.filter((w) => w.walletSlot === slot);
    const slotResults = results.filter((r) => r.slot === slot);
    const slotTotals = new Map<Asset, bigint>();
    const slotBreakdown = new Map<Asset, { network: Chain; balance: string; ok: boolean }[]>();
    for (const r of slotResults) {
      slotTotals.set(r.asset, (slotTotals.get(r.asset) ?? 0n) + r.units);
      const list = slotBreakdown.get(r.asset) ?? [];
      list.push({ network: r.chain, balance: assetHuman(r.asset, r.units), ok: r.ok });
      slotBreakdown.set(r.asset, list);
    }

    let wLocal = 0;
    let wInr = 0;
    let wUsdt = 0;
    const wAssets = ASSETS.map((asset) => {
      const units = slotTotals.get(asset) ?? 0n;
      const human = assetHuman(asset, units);
      const t = tickerByAsset.get(asset);
      const inrPrice = t?.inr ?? 0;
      const usdPrice = t?.usd ?? 0;
      const localPrice = currency.code === 'INR' ? inrPrice : usdPrice * fxRate;
      const inrVal = Number(human) * inrPrice;
      const localVal = Number(human) * localPrice;
      wInr += inrVal;
      wLocal += localVal;
      wUsdt += Number(human) * usdPrice;
      return {
        asset,
        available: human,
        inrValue: Math.round(inrVal * 100) / 100,
        localValue: Math.round(localVal * 100) / 100,
        networks: slotBreakdown.get(asset) ?? [],
      };
    });

    const addresses: Partial<Record<Chain, string>> = {};
    for (const w of slotWallets) addresses[w.chain] = w.address;
    const primary = slotWallets[0];
    return {
      slot,
      name: `Wallet ${slot}`,
      theme: WALLET_SLOT_THEMES[slot],
      provider: primary.walletProvider,
      label: primary.label || primary.walletProvider,
      chains: slotWallets.map((w) => w.chain),
      addresses,
      primaryAddress: primary.address,
      totalInr: Math.round(wInr * 100) / 100,
      totalLocal: Math.round(wLocal * 100) / 100,
      usdtEquivalent: Math.round(wUsdt * 100) / 100,
      assets: wAssets,
    };
  });

  return {
    mode: 'non-custodial' as const,
    network: config.NETWORK,
    countryCode,
    currencyCode: currency.code,
    currencySymbol: currency.symbol,
    hasLinkedWallet: linked.length > 0,
    linkedWallets: linked,
    walletCards,
    totalInr: Math.round(totalInr * 100) / 100,
    totalLocal: Math.round(totalLocal * 100) / 100,
    totalUsdt: Math.round(totalUsdt * 100) / 100,
    assets,
  };
}

export async function getReceiveInfo(userId: string) {
  const linked = await getLinkedWalletMap(userId);
  const addresses: { asset: Asset; network: Chain; label: string; address: string; walletProvider: string }[] = [];
  if (linked.BSC) {
    addresses.push(
      { asset: 'USDT', network: 'BSC', label: 'USDT · BNB Smart Chain (BEP-20)', address: linked.BSC.address, walletProvider: linked.BSC.walletProvider },
      { asset: 'BNB', network: 'BSC', label: 'BNB Smart Chain (BEP-20)', address: linked.BSC.address, walletProvider: linked.BSC.walletProvider },
    );
  }
  if (linked.TRON) {
    addresses.push({ asset: 'USDT', network: 'TRON', label: 'USDT · TRON (TRC-20)', address: linked.TRON.address, walletProvider: linked.TRON.walletProvider });
  }
  if (linked.SOL) {
    addresses.push({ asset: 'SOL', network: 'SOL', label: 'Solana', address: linked.SOL.address, walletProvider: linked.SOL.walletProvider });
  }
  if (linked.BTC) {
    addresses.push({ asset: 'BTC', network: 'BTC', label: 'Bitcoin', address: linked.BTC.address, walletProvider: linked.BTC.walletProvider });
  }
  return {
    network: config.NETWORK,
    hasLinkedWallet: addresses.length > 0,
    addresses,
  };
}

export function getAssetConfig() {
  return ASSETS.map((asset) => ({
    asset,
    name: ASSET_META[asset].name,
    decimals: DECIMALS[asset],
    networks: ASSET_CHAINS[asset].map((chain) => ({
      chain,
      withdrawFee: '0',
    })),
    minWithdrawal: '0',
  }));
}
