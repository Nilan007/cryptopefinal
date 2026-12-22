import { clearTokens, getTokens, saveTokens } from './storage';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:4000').replace(/\/$/, '');

export function resolveAvatarUrl(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let onSessionExpired: (() => void) | null = null;
export function setSessionExpiredHandler(fn: () => void) {
  onSessionExpired = fn;
}

let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshing) {
    refreshing = (async () => {
      const { refresh } = await getTokens();
      if (!refresh) return null;
      const res = await fetch(`${API_URL}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refresh }),
      }).catch(() => null);
      if (!res || !res.ok) {
        if (res && res.status === 401) {
          await clearTokens();
          onSessionExpired?.();
        }
        return null;
      }
      const data = await res.json();
      await saveTokens(data.accessToken, data.refreshToken);
      return data.accessToken as string;
    })().finally(() => {
      setTimeout(() => (refreshing = null), 0);
    });
  }
  return refreshing;
}

async function request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const { access } = await getTokens();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'No internet connection or server unreachable');
  }

  if (res.status === 401 && retry && !path.startsWith('/v1/auth/')) {
    const token = await refreshAccessToken();
    if (token) return request<T>(method, path, body, false);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'ERROR', data.message ?? 'Something went wrong');
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  patch: <T>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}),
  delete: <T>(p: string) => request<T>('DELETE', p),
};

// ---------- Types ----------
export type Asset = 'BTC' | 'BNB' | 'SOL' | 'USDT';
export type Network = 'BTC' | 'BSC' | 'SOL' | 'TRON';

export interface Profile {
  id: string;
  phone: string;
  payId: string | null;
  name: string | null;
  gender?: 'male' | 'female' | 'other';
  avatarUrl?: string | null;
  countryCode?: string;
  countryDialCode?: string | null;
  currencyCode?: string;
  language?: string;
  email?: string | null;
  idProofType?: string | null;
  idProofMasked?: string | null;
  kycStatus: string;
  hasPin: boolean;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  defaultPayout?: PayoutMethod | null;
  payoutMethods?: PayoutMethod[];
  isAdmin?: boolean;
}

export type WalletSlot = 1 | 2 | 3 | 4;

export interface LinkedWallet {
  walletSlot: WalletSlot;
  chain: Network;
  address: string;
  walletProvider: string;
  label: string | null;
  updatedAt: string;
}

export interface WalletCard {
  slot: WalletSlot;
  name: string;
  theme: 'navy' | 'orange' | 'tether' | 'violet';
  provider: string;
  label: string;
  chains: Network[];
  addresses: Partial<Record<Network, string>>;
  primaryAddress: string;
  totalInr: number;
  totalLocal: number;
  usdtEquivalent: number;
  assets: {
    asset: Asset;
    available: string;
    inrValue: number;
    localValue: number;
    networks: { network: Network; balance: string; ok: boolean }[];
  }[];
}

export interface Balances {
  mode: 'non-custodial';
  network: string;
  countryCode?: string;
  currencyCode?: string;
  currencySymbol?: string;
  hasLinkedWallet: boolean;
  linkedWallets: LinkedWallet[];
  walletCards?: WalletCard[];
  totalInr: number;
  totalLocal?: number;
  totalUsdt?: number;
  assets: {
    asset: Asset;
    name: string;
    available: string;
    pending: string;
    linked: boolean;
    networks: { network: Network; balance: string; ok: boolean; walletSlot?: WalletSlot }[];
    inrPrice: number;
    inrValue: number;
    localPrice?: number;
    localValue?: number;
  }[];
}

export interface Quote {
  recipient:
    | { kind: 'user'; payId: string | null; name: string | null; address: string }
    | { kind: 'external'; address: string };
  asset: Asset;
  network: Network;
  amount: string;
  inrValue: number;
  fee: string;
  total: string;
  speed: string;
}

export type UnsignedWalletRequest =
  | {
      kind: 'evm';
      chain: 'BSC';
      chainId: number;
      caip2: string;
      method: 'eth_sendTransaction';
      tx: { from: string; to: string; value: string; data: string };
      deepLinks: { trust: string; metamask: string };
    }
  | {
      kind: 'solana';
      chain: 'SOL';
      caip2: string;
      method: 'solana_signAndSendTransaction';
      from: string;
      to: string;
      lamports: string;
      transaction: string;
      deepLinks: { phantom: string; trust: string };
    }
  | {
      kind: 'tron';
      chain: 'TRON';
      caip2: string;
      method: 'tron_signTransaction';
      from: string;
      to: string;
      contractAddress: string;
      amountUnits: string;
      unsignedTx: Record<string, unknown> | null;
      deepLinks: { trust: string };
    }
  | {
      kind: 'bitcoin';
      chain: 'BTC';
      method: 'bip21_deeplink';
      to: string;
      amountBtc: string;
      bip21Uri: string;
      deepLinks: { bitcoin: string; trust: string };
    };

export interface PreparedPayment {
  quote: Quote;
  senderWallet: { address: string; walletProvider: string; walletSlot?: WalletSlot; label?: string | null } | null;
  walletRequest: UnsignedWalletRequest;
}

export interface Tx {
  id: string;
  cpayTxId: string;
  type: 'DEPOSIT' | 'INTERNAL' | 'WITHDRAWAL' | 'DIRECT';
  status: 'PENDING' | 'PROCESSING' | 'TRANSFERRED' | 'COMPLETED' | 'FAILED';
  rawStatus?: string;
  direction: 'IN' | 'OUT';
  asset: Asset;
  network: Network | null;
  amount: string;
  inrValue: number | null;
  fee: string;
  from: { payId: string | null; name: string | null; address: string | null; countryCode?: string | null };
  to: { payId: string | null; name: string | null; address: string | null; countryCode?: string | null };
  counterparty:
    | { kind: 'user'; payId: string | null; name: string | null; address?: string | null }
    | { kind: 'external'; address: string | null };
  note: string | null;
  txHash: string | null;
  explorerUrl: string | null;
  error: string | null;
  createdAt: string;
}

export interface ReceiveInfo {
  network: string;
  hasLinkedWallet: boolean;
  addresses: { asset: Asset; network: Network; label: string; address: string; walletProvider: string }[];
}

export interface TickerItem {
  asset: Asset;
  name: string;
  inr: number;
  usd: number;
  change1h?: number;
  change24h: number;
  logo?: string;
  localPrice?: number;
  currencySymbol?: string;
  currencyCode?: string;
}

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

export interface PayoutMethod {
  id: string;
  countryCode: string;
  currencyCode: string;
  methodType: string;
  accountHolder: string;
  upiId: string | null;
  upiQrData: string | null;
  bankName: string | null;
  accountNumber: string | null;
  routingCode: string | null;
  isDefault: boolean;
  createdAt: string;
}

export interface DirectoryUser {
  id: string;
  name: string;
  payId: string | null;
  phoneMasked: string;
  networks: Network[];
}

export interface PeerThread {
  peer: DirectoryUser & { addresses: Partial<Record<Network, string>> };
  items: Tx[];
}

export interface FiatCurrency {
  code: string;
  name: string;
  symbol: string;
  flag: string;
  perUsd: number;
}

export interface SwapRecord {
  id: string;
  cpaySwapId: string;
  user: { id: string; name: string; payId: string | null; phone: string | null };
  asset: Asset;
  network: Network;
  cryptoAmount: string;
  fiatCurrency: string;
  fiatSymbol: string;
  fiatAmount: number;
  exchangeRate: number;
  payoutDetails: string | null;
  fromAddress: string | null;
  treasuryAddress: string;
  txHash: string | null;
  explorerUrl: string | null;
  treasuryVerified: boolean;
  verifyMessage: string | null;
  verifiedAt: string | null;
  status: 'PENDING_VERIFY' | 'VERIFIED' | 'COMPLETED' | 'FAILED';
  adminNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface PreparedSwap {
  quote: {
    asset: Asset;
    network: Network;
    amount: string;
    fiatCurrency: string;
    fiatSymbol: string;
    fiatAmount: number;
    exchangeRate: number;
    treasuryAddress: string;
    payoutDetails: string | null;
  };
  senderWallet: { address: string; walletProvider: string } | null;
  walletRequest: UnsignedWalletRequest;
}

export interface AdminOverview {
  totalUsers: number;
  totalLinkedWallets: number;
  totalTransactions: number;
  swaps: { total: number; pending: number; verified: number; completed: number; failed: number };
  treasuryWallets: {
    label: string;
    chain: string;
    asset: string;
    address: string;
    balance?: string;
    balanceOk?: boolean;
  }[];
}

export interface AdminUser {
  id: string;
  name: string;
  payId: string | null;
  phone: string;
  countryCode?: string;
  currencyCode?: string;
  gender?: string | null;
  idProofType?: string | null;
  idProofMasked?: string | null;
  hasIdProofDoc?: boolean;
  kycStatus: string;
  status: string;
  walletCount: number;
  swapCount: number;
  goldHoldingsMg?: number;
  createdAt: string;
}
