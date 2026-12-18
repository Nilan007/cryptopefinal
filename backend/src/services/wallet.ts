import { adapter } from '../chains';
import { config } from '../config';
import { ASSETS, ASSET_CHAINS, ASSET_META, Asset, CHAINS, Chain, DECIMALS, assetHuman, isChain } from '../lib/assets';
import { one, q } from '../lib/db';
import { badRequest } from '../lib/errors';
import { getUsdToFiatRates, TOP_25_CURRENCIES } from '../lib/fiat';
import { getMarketTicker } from '../lib/prices';

export interface LinkedWallet {
  chain: Chain;
  address: string;
  walletProvider: string;
  label: string | null;
  updatedAt: string;
}

export async function listLinkedWallets(userId: string): Promise<LinkedWallet[]> {
  const rows = await q<{
    chain: Chain;
    address: string;
    wallet_provider: string;
    label: string | null;
    updated_at: string;
  }>('SELECT chain, address, wallet_provider, label, updated_at FROM linked_wallets WHERE user_id = $1 ORDER BY chain', [userId]);
  return rows.map((r) => ({
    chain: r.chain,
    address: r.address,
    walletProvider: r.wallet_provider,
    label: r.label,
    updatedAt: r.updated_at,
  }));
}

export async function getLinkedWalletMap(userId: string): Promise<Partial<Record<Chain, LinkedWallet>>> {
  const list = await listLinkedWallets(userId);
  const out: Partial<Record<Chain, LinkedWallet>> = {};
  for (const w of list) out[w.chain] = w;
  return out;
}

export async function linkWallets(
  userId: string,
  wallets: { chain: string; address: string; walletProvider?: string; label?: string }[],
): Promise<LinkedWallet[]> {
  if (!wallets.length) throw badRequest('INVALID_WALLETS', 'Provide at least one wallet address');
  for (const item of wallets) {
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
      `INSERT INTO linked_wallets (user_id, chain, address, wallet_provider, label, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id, chain)
       DO UPDATE SET address = EXCLUDED.address, wallet_provider = EXCLUDED.wallet_provider, label = EXCLUDED.label, updated_at = now()`,
      [userId, chain, normalized, provider, label],
    );
  }
  return listLinkedWallets(userId);
}

export async function unlinkWallet(userId: string, chainInput: string): Promise<LinkedWallet[]> {
  const chain = chainInput.toUpperCase();
  if (!isChain(chain)) throw badRequest('INVALID_CHAIN', `Unsupported chain: ${chainInput}`);
  await q('DELETE FROM linked_wallets WHERE user_id = $1 AND chain = $2', [userId, chain]);
  return listLinkedWallets(userId);
}

async function safeOnChainBalance(chain: Chain, address: string, asset: Asset): Promise<{ units: bigint; ok: boolean }> {
  try {
    const units = await Promise.race([
      adapter(chain).getBalance(address, asset),
      new Promise<bigint>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
    ]);
    return { units, ok: true };
  } catch {
    return { units: 0n, ok: false };
  }
}

/**
 * Fetches REAL live on-chain balances directly from the blockchain for the user's linked wallets.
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
  const byChain = new Map(linked.map((w) => [w.chain, w]));
  const tickerByAsset = new Map(ticker.items.map((t) => [t.asset, t]));

  const queries: Promise<{ asset: Asset; chain: Chain; units: bigint; ok: boolean }>[] = [];
  for (const chain of CHAINS) {
    const w = byChain.get(chain);
    if (!w) continue;
    const assetsOnChain: Asset[] = chain === 'BSC' ? ['BNB', 'USDT'] : chain === 'TRON' ? ['USDT'] : [chain];
    for (const asset of assetsOnChain) {
      queries.push(
        safeOnChainBalance(chain, w.address, asset).then((res) => ({
          asset,
          chain,
          units: res.units,
          ok: res.ok,
        })),
      );
    }
  }

  const results = await Promise.all(queries);
  const totals = new Map<Asset, bigint>();
  const chainBreakdown = new Map<Asset, { network: Chain; balance: string; ok: boolean }[]>();
  for (const r of results) {
    totals.set(r.asset, (totals.get(r.asset) ?? 0n) + r.units);
    const list = chainBreakdown.get(r.asset) ?? [];
    list.push({ network: r.chain, balance: assetHuman(r.asset, r.units), ok: r.ok });
    chainBreakdown.set(r.asset, list);
  }

  let totalInr = 0;
  let totalLocal = 0;
  const fxRate = fx[currency.code] ?? currency.fallbackPerUsd;
  const assets = ASSETS.map((asset) => {
    const units = totals.get(asset) ?? 0n;
    const human = assetHuman(asset, units);
    const t = tickerByAsset.get(asset);
    const inrPrice = t?.inr ?? 0;
    const localPrice = currency.code === 'INR' ? inrPrice : (t?.usd ?? 0) * fxRate;
    const inr = Number(human) * inrPrice;
    const local = Number(human) * localPrice;
    totalInr += inr;
    totalLocal += local;
    const supportedChains = ASSET_CHAINS[asset];
    const isLinked = supportedChains.some((c) => byChain.has(c));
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

  return {
    mode: 'non-custodial' as const,
    network: config.NETWORK,
    countryCode,
    currencyCode: currency.code,
    currencySymbol: currency.symbol,
    hasLinkedWallet: linked.length > 0,
    linkedWallets: linked,
    totalInr: Math.round(totalInr * 100) / 100,
    totalLocal: Math.round(totalLocal * 100) / 100,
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
