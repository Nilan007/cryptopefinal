import { config } from '../config';
import { ASSETS, ASSET_META, Asset } from './assets';
import { redis } from './redis';
import { logger } from './logger';

const CACHE_KEY = 'prices:inr';
const TICKER_CACHE_KEY = 'prices:ticker:v3';

export interface TickerItem {
  asset: Asset;
  name: string;
  inr: number;
  usd: number;
  change1h: number;
  change24h: number;
  logo: string;
}

const FALLBACK_LOGOS: Record<Asset, string> = {
  BTC: 'https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png',
  BNB: 'https://coin-images.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
  SOL: 'https://coin-images.coingecko.com/coins/images/4128/large/solana.png',
  USDT: 'https://coin-images.coingecko.com/coins/images/325/large/Tether.png',
};

const FALLBACK_TICKER: TickerItem[] = [
  { asset: 'BTC', name: 'Bitcoin', inr: 8250000, usd: 95000, change1h: 0.32, change24h: 1.84, logo: FALLBACK_LOGOS.BTC },
  { asset: 'BNB', name: 'BNB', inr: 56200, usd: 648, change1h: -0.18, change24h: 0.92, logo: FALLBACK_LOGOS.BNB },
  { asset: 'SOL', name: 'Solana', inr: 16400, usd: 189, change1h: 0.64, change24h: 3.15, logo: FALLBACK_LOGOS.SOL },
  { asset: 'USDT', name: 'Tether USD', inr: 86.8, usd: 1.0, change1h: 0.01, change24h: 0.01, logo: FALLBACK_LOGOS.USDT },
];

function cgHeaders(): Record<string, string> {
  return config.COINGECKO_API_KEY ? { 'x-cg-demo-api-key': config.COINGECKO_API_KEY } : {};
}

/** Live crypto ticker using CoinGecko API key: live INR, USD, 1h & 24h change, and official crypto logo URLs. Cached 45s. */
export async function getMarketTicker(): Promise<{ updatedAt: string; items: TickerItem[] }> {
  const cached = await redis.get(TICKER_CACHE_KEY);
  if (cached) return JSON.parse(cached);

  const ids = ASSETS.map((a) => ASSET_META[a].coingeckoId).join(',');
  try {
    const [inrRes, usdRes] = await Promise.all([
      fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=inr&ids=${ids}&price_change_percentage=1h,24h`, {
        headers: cgHeaders(),
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&price_change_percentage=1h,24h`, {
        headers: cgHeaders(),
        signal: AbortSignal.timeout(5000),
      }),
    ]);

    if (!inrRes.ok) throw new Error(`coingecko markets ${inrRes.status}`);
    const inrData = (await inrRes.json()) as {
      id: string;
      current_price?: number;
      price_change_percentage_1h_in_currency?: number | null;
      price_change_percentage_24h?: number | null;
      image?: string;
    }[];
    const usdData = usdRes.ok
      ? ((await usdRes.json()) as {
          id: string;
          current_price?: number;
          price_change_percentage_1h_in_currency?: number | null;
        }[])
      : [];

    const byInr = new Map(inrData.map((r) => [r.id, r]));
    const byUsd = new Map(usdData.map((r) => [r.id, r]));

    const items: TickerItem[] = ASSETS.map((a) => {
      const id = ASSET_META[a].coingeckoId;
      const rInr = byInr.get(id);
      const rUsd = byUsd.get(id);
      const fb = FALLBACK_TICKER.find((f) => f.asset === a)!;
      const raw1h = rInr?.price_change_percentage_1h_in_currency ?? rUsd?.price_change_percentage_1h_in_currency ?? fb.change1h;
      const raw24h = rInr?.price_change_percentage_24h ?? fb.change24h;
      return {
        asset: a,
        name: ASSET_META[a].name,
        inr: rInr?.current_price ?? fb.inr,
        usd: rUsd?.current_price ?? fb.usd,
        change1h: Math.round((raw1h + Number.EPSILON) * 100) / 100,
        change24h: Math.round((raw24h + Number.EPSILON) * 100) / 100,
        logo: rInr?.image || FALLBACK_LOGOS[a],
      };
    });

    const payload = { updatedAt: new Date().toISOString(), items };
    await redis.set(TICKER_CACHE_KEY, JSON.stringify(payload), 'EX', 45);
    await redis.set(TICKER_CACHE_KEY + ':last', JSON.stringify(payload));
    return payload;
  } catch (err) {
    logger.warn({ err }, 'coingecko markets fetch failed, using last known');
    const last = await redis.get(TICKER_CACHE_KEY + ':last');
    if (last) return JSON.parse(last);
    return { updatedAt: new Date().toISOString(), items: FALLBACK_TICKER };
  }
}

export async function getInrPrices(): Promise<Record<Asset, number>> {
  const cached = await redis.get(CACHE_KEY);
  if (cached) return JSON.parse(cached);

  try {
    const ticker = await getMarketTicker();
    const out = Object.fromEntries(ticker.items.map((t) => [t.asset, t.inr])) as Record<Asset, number>;
    await redis.set(CACHE_KEY, JSON.stringify(out), 'EX', 60);
    await redis.set(CACHE_KEY + ':last', JSON.stringify(out));
    return out;
  } catch {
    const last = await redis.get(CACHE_KEY + ':last');
    if (last) return JSON.parse(last);
    return Object.fromEntries(FALLBACK_TICKER.map((t) => [t.asset, t.inr])) as Record<Asset, number>;
  }
}
