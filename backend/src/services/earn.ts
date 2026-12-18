import { redis } from '../lib/redis';
import { logger } from '../lib/logger';

export interface YieldPool {
  id: string;
  platform: string;
  symbol: string;
  chain: string;
  apy: number;
  tvlUsd: number;
  stablecoin: boolean;
  risk: 'Low' | 'Medium' | 'High';
  url: string;
}

const CACHE_KEY = 'earn:top25:v1';
const REFRESH_TTL_SEC = 3 * 60 * 60; // Refresh every 3 hours

const PROTOCOL_URLS: Record<string, string> = {
  lido: 'https://stake.lido.fi/',
  'aave-v3': 'https://app.aave.com/',
  'compound-v3': 'https://app.compound.finance/',
  'binance-staked-eth': 'https://www.binance.com/en/eth2',
  'jito-liquid-staking': 'https://www.jito.network/staking/',
  kamino: 'https://app.kamino.finance/',
  'kamino-lend': 'https://app.kamino.finance/',
  venus: 'https://app.venus.io/',
  'pancakeswap-amm-v3': 'https://pancakeswap.finance/farms',
  'rocket-pool': 'https://stake.rocketpool.net/',
  morpho: 'https://app.morpho.org/',
  pendle: 'https://app.pendle.finance/',
  ethena: 'https://app.ethena.fi/',
  spark: 'https://app.spark.fi/',
  marinade: 'https://marinade.finance/app/',
  justlend: 'https://app.justlend.org/',
  'uniswap-v3': 'https://app.uniswap.org/pools',
  'curve-dex': 'https://curve.fi/',
  'yearn-finance': 'https://yearn.fi/',
  'convex-finance': 'https://www.convexfinance.com/',
  raydium: 'https://raydium.io/liquidity-pools/',
  drift: 'https://app.drift.trade/earn',
  gmx: 'https://app.gmx.io/',
  sky: 'https://app.sky.money/',
  fluid: 'https://fluid.instadapp.io/',
};

const FALLBACK_TOP_25: YieldPool[] = [
  { id: '1', platform: 'Lido', symbol: 'stETH', chain: 'Ethereum', apy: 3.18, tvlUsd: 28500000000, stablecoin: false, risk: 'Low', url: 'https://stake.lido.fi/' },
  { id: '2', platform: 'Aave V3', symbol: 'USDT', chain: 'Ethereum', apy: 5.42, tvlUsd: 4200000000, stablecoin: true, risk: 'Low', url: 'https://app.aave.com/' },
  { id: '3', platform: 'Aave V3', symbol: 'USDC', chain: 'Arbitrum', apy: 6.15, tvlUsd: 1150000000, stablecoin: true, risk: 'Low', url: 'https://app.aave.com/' },
  { id: '4', platform: 'Jito', symbol: 'JitoSOL', chain: 'Solana', apy: 7.85, tvlUsd: 2900000000, stablecoin: false, risk: 'Low', url: 'https://www.jito.network/staking/' },
  { id: '5', platform: 'Ethena', symbol: 'sUSDe', chain: 'Ethereum', apy: 11.4, tvlUsd: 3600000000, stablecoin: true, risk: 'Medium', url: 'https://app.ethena.fi/' },
  { id: '6', platform: 'Sky (Maker)', symbol: 'sUSDS', chain: 'Ethereum', apy: 6.5, tvlUsd: 2100000000, stablecoin: true, risk: 'Low', url: 'https://app.sky.money/' },
  { id: '7', platform: 'Binance Staked', symbol: 'WBETH', chain: 'BSC', apy: 3.25, tvlUsd: 5400000000, stablecoin: false, risk: 'Low', url: 'https://www.binance.com/en/eth2' },
  { id: '8', platform: 'Kamino Lend', symbol: 'USDC', chain: 'Solana', apy: 8.92, tvlUsd: 890000000, stablecoin: true, risk: 'Low', url: 'https://app.kamino.finance/' },
  { id: '9', platform: 'Kamino Lend', symbol: 'USDT', chain: 'Solana', apy: 8.45, tvlUsd: 540000000, stablecoin: true, risk: 'Low', url: 'https://app.kamino.finance/' },
  { id: '10', platform: 'Venus Protocol', symbol: 'USDT', chain: 'BSC', apy: 6.84, tvlUsd: 620000000, stablecoin: true, risk: 'Low', url: 'https://app.venus.io/' },
  { id: '11', platform: 'Venus Protocol', symbol: 'BNB', chain: 'BSC', apy: 2.95, tvlUsd: 480000000, stablecoin: false, risk: 'Low', url: 'https://app.venus.io/' },
  { id: '12', platform: 'JustLend', symbol: 'USDT', chain: 'Tron', apy: 5.75, tvlUsd: 780000000, stablecoin: true, risk: 'Low', url: 'https://app.justlend.org/' },
  { id: '13', platform: 'Compound V3', symbol: 'USDC', chain: 'Base', apy: 5.9, tvlUsd: 410000000, stablecoin: true, risk: 'Low', url: 'https://app.compound.finance/' },
  { id: '14', platform: 'Morpho', symbol: 'USDC', chain: 'Base', apy: 7.45, tvlUsd: 670000000, stablecoin: true, risk: 'Medium', url: 'https://app.morpho.org/' },
  { id: '15', platform: 'Pendle', symbol: 'PT-sUSDe', chain: 'Ethereum', apy: 14.2, tvlUsd: 910000000, stablecoin: true, risk: 'Medium', url: 'https://app.pendle.finance/' },
  { id: '16', platform: 'Rocket Pool', symbol: 'rETH', chain: 'Ethereum', apy: 2.88, tvlUsd: 3100000000, stablecoin: false, risk: 'Low', url: 'https://stake.rocketpool.net/' },
  { id: '17', platform: 'Marinade', symbol: 'mSOL', chain: 'Solana', apy: 7.4, tvlUsd: 1350000000, stablecoin: false, risk: 'Low', url: 'https://marinade.finance/app/' },
  { id: '18', platform: 'Spark', symbol: 'sDAI', chain: 'Ethereum', apy: 5.5, tvlUsd: 1400000000, stablecoin: true, risk: 'Low', url: 'https://app.spark.fi/' },
  { id: '19', platform: 'PancakeSwap V3', symbol: 'USDT-USDC', chain: 'BSC', apy: 9.15, tvlUsd: 195000000, stablecoin: true, risk: 'Medium', url: 'https://pancakeswap.finance/farms' },
  { id: '20', platform: 'Curve Finance', symbol: '3Pool', chain: 'Ethereum', apy: 4.8, tvlUsd: 310000000, stablecoin: true, risk: 'Low', url: 'https://curve.fi/' },
  { id: '21', platform: 'Convex Finance', symbol: 'crvUSD', chain: 'Ethereum', apy: 7.9, tvlUsd: 240000000, stablecoin: true, risk: 'Medium', url: 'https://www.convexfinance.com/' },
  { id: '22', platform: 'Fluid Lending', symbol: 'USDT', chain: 'Ethereum', apy: 7.12, tvlUsd: 320000000, stablecoin: true, risk: 'Medium', url: 'https://fluid.instadapp.io/' },
  { id: '23', platform: 'Drift Earn', symbol: 'USDC', chain: 'Solana', apy: 10.35, tvlUsd: 215000000, stablecoin: true, risk: 'Medium', url: 'https://app.drift.trade/earn' },
  { id: '24', platform: 'GMX V2', symbol: 'GM-SOL', chain: 'Arbitrum', apy: 16.8, tvlUsd: 185000000, stablecoin: false, risk: 'High', url: 'https://app.gmx.io/' },
  { id: '25', platform: 'Yearn V3', symbol: 'USDC', chain: 'Polygon', apy: 8.2, tvlUsd: 145000000, stablecoin: true, risk: 'Medium', url: 'https://yearn.fi/' },
];

function prettyProject(slug: string): string {
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Fetches Top 25 live yielding DeFi / Staking platforms from DeFiLlama Yields API.
 * Cached in Redis for 3 hours (refreshes automatically every 3 hours).
 */
export async function getTop25YieldPlatforms(): Promise<{
  updatedAt: string;
  nextRefreshAt: string;
  refreshIntervalHours: number;
  items: YieldPool[];
}> {
  const cached = await redis.get(CACHE_KEY);
  if (cached) return JSON.parse(cached);

  const now = Date.now();
  const nextRefreshAt = new Date(now + REFRESH_TTL_SEC * 1000).toISOString();

  try {
    const res = await fetch('https://yields.llama.fi/pools', { signal: AbortSignal.timeout(7000) });
    if (!res.ok) throw new Error(`defillama ${res.status}`);
    const json = (await res.json()) as {
      data?: {
        pool: string;
        project: string;
        symbol: string;
        chain: string;
        apy?: number;
        tvlUsd?: number;
        stablecoin?: boolean;
      }[];
    };

    const filtered = (json.data ?? [])
      .filter((p) => (p.tvlUsd ?? 0) >= 25_000_000 && (p.apy ?? 0) >= 2 && (p.apy ?? 0) <= 40)
      .sort((a, b) => (b.tvlUsd ?? 0) - (a.tvlUsd ?? 0));

    // Keep diverse top 25 pools (at most 2 per protocol)
    const seen = new Map<string, number>();
    const top25: YieldPool[] = [];
    for (const p of filtered) {
      const count = seen.get(p.project) ?? 0;
      if (count >= 2) continue;
      seen.set(p.project, count + 1);
      const apy = Math.round(((p.apy ?? 0) + Number.EPSILON) * 100) / 100;
      const risk: YieldPool['risk'] = apy > 15 ? 'High' : apy > 8 ? 'Medium' : 'Low';
      top25.push({
        id: p.pool,
        platform: prettyProject(p.project),
        symbol: p.symbol,
        chain: p.chain,
        apy,
        tvlUsd: Math.round(p.tvlUsd ?? 0),
        stablecoin: Boolean(p.stablecoin),
        risk,
        url: PROTOCOL_URLS[p.project] ?? `https://defillama.com/yields/pool/${p.pool}`,
      });
      if (top25.length >= 25) break;
    }

    const items = top25.length >= 15 ? top25 : FALLBACK_TOP_25;
    const payload = {
      updatedAt: new Date(now).toISOString(),
      nextRefreshAt,
      refreshIntervalHours: 3,
      items,
    };
    await redis.set(CACHE_KEY, JSON.stringify(payload), 'EX', REFRESH_TTL_SEC);
    await redis.set(CACHE_KEY + ':last', JSON.stringify(payload));
    return payload;
  } catch (err) {
    logger.warn({ err }, 'yield fetch failed, using cached/fallback top 25');
    const last = await redis.get(CACHE_KEY + ':last');
    if (last) return JSON.parse(last);
    return {
      updatedAt: new Date(now).toISOString(),
      nextRefreshAt,
      refreshIntervalHours: 3,
      items: FALLBACK_TOP_25,
    };
  }
}
