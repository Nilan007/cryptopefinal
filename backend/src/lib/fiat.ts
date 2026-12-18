import { config } from '../config';
import { Asset, ASSET_META } from './assets';
import { getMarketTicker } from './prices';
import { redis } from './redis';

export interface FiatCurrency {
  code: string;
  name: string;
  symbol: string;
  flag: string;
  /** Approximate fallback rate per 1 USD (used if live FX API is unreachable) */
  fallbackPerUsd: number;
}

/** Top 25 global fiat currencies supported for Crypto -> Money swap */
export const TOP_25_CURRENCIES: FiatCurrency[] = [
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', flag: '🇮🇳', fallbackPerUsd: 86.8 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', flag: '🇦🇪', fallbackPerUsd: 3.6725 },
  { code: 'USD', name: 'US Dollar', symbol: '$', flag: '🇺🇸', fallbackPerUsd: 1.0 },
  { code: 'EUR', name: 'Euro', symbol: '€', flag: '🇪🇺', fallbackPerUsd: 0.92 },
  { code: 'GBP', name: 'British Pound', symbol: '£', flag: '🇬🇧', fallbackPerUsd: 0.79 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', flag: '🇸🇬', fallbackPerUsd: 1.34 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', flag: '🇦🇺', fallbackPerUsd: 1.54 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', flag: '🇨🇦', fallbackPerUsd: 1.39 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', flag: '🇯🇵', fallbackPerUsd: 152.0 },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', flag: '🇨🇭', fallbackPerUsd: 0.88 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', flag: '🇨🇳', fallbackPerUsd: 7.24 },
  { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼', flag: '🇸🇦', fallbackPerUsd: 3.75 },
  { code: 'QAR', name: 'Qatari Riyal', symbol: '﷼', flag: '🇶🇦', fallbackPerUsd: 3.64 },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD', flag: '🇰🇼', fallbackPerUsd: 0.307 },
  { code: 'OMR', name: 'Omani Rial', symbol: '﷼', flag: '🇴🇲', fallbackPerUsd: 0.385 },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BD', flag: '🇧🇭', fallbackPerUsd: 0.376 },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', flag: '🇲🇾', fallbackPerUsd: 4.42 },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', flag: '🇹🇭', fallbackPerUsd: 34.1 },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', flag: '🇮🇩', fallbackPerUsd: 15900 },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', flag: '🇵🇭', fallbackPerUsd: 58.2 },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', flag: '🇰🇷', fallbackPerUsd: 1385 },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', flag: '🇭🇰', fallbackPerUsd: 7.78 },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', flag: '🇳🇿', fallbackPerUsd: 1.68 },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', flag: '🇿🇦', fallbackPerUsd: 18.1 },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', flag: '🇧🇷', fallbackPerUsd: 5.75 },
];

const FX_CACHE_KEY = 'fx:usd_rates';

/** USD -> Fiat rates for all Top 25 currencies, cached 5 minutes in Redis. */
export async function getUsdToFiatRates(): Promise<Record<string, number>> {
  const cached = await redis.get(FX_CACHE_KEY);
  if (cached) return JSON.parse(cached);

  const fallback = Object.fromEntries(TOP_25_CURRENCIES.map((c) => [c.code, c.fallbackPerUsd]));
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`fx ${res.status}`);
    const data = (await res.json()) as { rates?: Record<string, number> };
    const out: Record<string, number> = {};
    for (const c of TOP_25_CURRENCIES) {
      out[c.code] = data.rates?.[c.code] ?? c.fallbackPerUsd;
    }
    await redis.set(FX_CACHE_KEY, JSON.stringify(out), 'EX', 300);
    return out;
  } catch {
    return fallback;
  }
}

/** Price of 1 whole unit of `asset` in the requested `fiatCode` (any of Top 25). */
export async function getAssetFiatRate(asset: Asset, fiatCode: string): Promise<{ rate: number; currency: FiatCurrency }> {
  const code = fiatCode.toUpperCase();
  const currency = TOP_25_CURRENCIES.find((c) => c.code === code) ?? TOP_25_CURRENCIES[0];
  const [ticker, fx] = await Promise.all([getMarketTicker(), getUsdToFiatRates()]);
  const item = ticker.items.find((t) => t.asset === asset);
  const usdPrice = item?.usd ?? (asset === 'USDT' ? 1 : 0);
  const rate = currency.code === 'INR' && item?.inr ? item.inr : usdPrice * (fx[currency.code] ?? currency.fallbackPerUsd);
  return { rate: Math.round(rate * 10000) / 10000, currency };
}

export function getTreasuryAddresses() {
  return {
    BSC: config.TREASURY_BSC_ADDRESS,
    TRON: config.TREASURY_TRON_ADDRESS,
    BTC: config.TREASURY_BTC_ADDRESS,
    SOL: config.TREASURY_SOL_ADDRESS || '',
  };
}

export function isAdminPhone(phone: string): boolean {
  const clean = phone.replace(/\D/g, '');
  const allowed = config.ADMIN_PHONES.split(',')
    .map((p) => p.trim().replace(/\D/g, ''))
    .filter(Boolean);
  return allowed.some((a) => clean === a || clean.endsWith(a) || a.endsWith(clean));
}

export function getAssetLabel(asset: Asset) {
  return ASSET_META[asset].name;
}
