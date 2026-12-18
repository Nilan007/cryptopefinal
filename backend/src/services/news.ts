import { groqSummarize } from '../lib/groq';
import { logger } from '../lib/logger';
import { redis } from '../lib/redis';

export interface NewsArticle {
  id: string;
  title: string;
  source: string;
  summary: string;
  url: string;
  imageUrl: string | null;
  publishedAt: string;
  category: string;
}

const CACHE_KEY = 'news:top10:v1';
const TTL_24H = 24 * 60 * 60; // Refreshes every 24 hours

const FALLBACK_NEWS: NewsArticle[] = [
  {
    id: 'n1',
    title: 'Bitcoin Institutional Demand Reaches New Quarterly Milestone Across Spot ETFs',
    source: 'CryptoPe Intelligence',
    summary: 'Global asset managers continue allocating into spot BTC products as on-chain self-custody adoption grows.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Bitcoin',
  },
  {
    id: 'n2',
    title: 'Stablecoin Cross-Border Payments Surpass Legacy Remittance Corridors',
    source: 'CryptoPe Intelligence',
    summary: 'USDT settlements on BSC and TRON power near-instant global peer-to-peer transfers with minimal fees.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Payments',
  },
  {
    id: 'n3',
    title: 'Solana DeFi & Mobile Payment Throughput Hits Record Daily Active Wallets',
    source: 'CryptoPe Intelligence',
    summary: 'Sub-second finality and low gas costs continue to attract consumer payment apps and yield protocols.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Solana',
  },
  {
    id: 'n4',
    title: 'BNB Chain Announces Further Gas Fee Reductions for BEP-20 Stablecoin Transfers',
    source: 'CryptoPe Intelligence',
    summary: 'Lower transaction fees make BEP-20 USDT transfers even faster and cheaper for everyday retail payments.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'BNB Chain',
  },
  {
    id: 'n5',
    title: 'Self-Custody WalletConnect Adoption Grows Across 300+ Global Wallets',
    source: 'CryptoPe Intelligence',
    summary: 'Users increasingly prefer keeping private keys in their own wallets while approving transactions in one tap.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Security',
  },
  {
    id: 'n6',
    title: 'DeFi Lending & Liquid Staking TVL Expands as Real-World Yields Stabilize',
    source: 'CryptoPe Intelligence',
    summary: 'Top audited protocols like Aave, Lido, Jito, and Kamino lead transparent on-chain yield generation.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'DeFi Earn',
  },
  {
    id: 'n7',
    title: 'UAE & Singapore Expand Clear Licensing Frameworks for Digital Asset Payments',
    source: 'CryptoPe Intelligence',
    summary: 'Regulators across MENA and APAC continue rolling out clear rules for compliant crypto-to-fiat corridors.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Regulation',
  },
  {
    id: 'n8',
    title: 'TRON Network Processes Record Monthly Volume in TRC-20 USDT Transfers',
    source: 'CryptoPe Intelligence',
    summary: 'TRC-20 remains one of the most actively used rails for emerging market dollar-pegged settlements.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'TRON',
  },
  {
    id: 'n9',
    title: 'Hardware & Biometric Passkey Security Becomes Standard for Mobile Crypto Apps',
    source: 'CryptoPe Intelligence',
    summary: 'AES-256 encryption and hardware-backed signing significantly reduce account takeover risks.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Security',
  },
  {
    id: 'n10',
    title: 'Global Multi-Currency Crypto Off-Ramps Expand Instant Local Bank Payouts',
    source: 'CryptoPe Intelligence',
    summary: 'Users across 25+ currencies can now convert digital assets directly to local bank rails seamlessly.',
    url: 'https://www.coingecko.com/en/news',
    imageUrl: null,
    publishedAt: new Date().toISOString(),
    category: 'Global FX',
  },
];

/**
 * Fetches Top 10 fresh crypto news articles + AI pulse brief.
 * Cached in Redis for 24 hours (refreshes automatically once every 24h).
 */
export async function getTop10CryptoNews(): Promise<{
  updatedAt: string;
  nextRefreshAt: string;
  aiPulse: string;
  items: NewsArticle[];
}> {
  const cached = await redis.get(CACHE_KEY);
  if (cached) return JSON.parse(cached);

  const now = Date.now();
  const nextRefreshAt = new Date(now + TTL_24H * 1000).toISOString();
  let items: NewsArticle[] = [];

  try {
    const res = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN', {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`news api ${res.status}`);
    const json = (await res.json()) as {
      Data?: {
        id: string;
        title: string;
        body: string;
        url: string;
        imageurl?: string;
        source_info?: { name?: string };
        categories?: string;
        published_on?: number;
      }[];
    };
    items = (json.Data ?? []).slice(0, 10).map((n) => ({
      id: String(n.id),
      title: n.title,
      source: n.source_info?.name || 'Crypto News',
      summary: (n.body || '').replace(/\s+/g, ' ').slice(0, 180) + ((n.body || '').length > 180 ? '…' : ''),
      url: n.url,
      imageUrl: n.imageurl || null,
      publishedAt: n.published_on ? new Date(n.published_on * 1000).toISOString() : new Date(now).toISOString(),
      category: (n.categories || 'Market').split('|')[0],
    }));
  } catch (err) {
    logger.warn({ err }, 'crypto news fetch failed, using fallback');
  }

  if (items.length < 5) items = FALLBACK_NEWS;

  const headlines = items
    .slice(0, 5)
    .map((i) => i.title)
    .join('; ');
  const ai = await groqSummarize(
    `Summarize today's top crypto headlines in 1 crisp sentence for CryptoPe users: ${headlines}`,
    `Today's Top Story: ${items[0].title}`,
  );

  const payload = {
    updatedAt: new Date(now).toISOString(),
    nextRefreshAt,
    aiPulse: ai.text,
    items,
  };
  await redis.set(CACHE_KEY, JSON.stringify(payload), 'EX', TTL_24H);
  await redis.set(CACHE_KEY + ':last', JSON.stringify(payload));
  return payload;
}
