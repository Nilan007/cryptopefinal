import 'react-native-get-random-values';
import { ImageSourcePropType, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SignClient from '@walletconnect/sign-client';
import type { SessionTypes } from '@walletconnect/types';
import type { Network, UnsignedWalletRequest } from './api';

export type WalletProviderId =
  | 'trust'
  | 'metamask'
  | 'phantom'
  | 'coinbase'
  | 'okx'
  | 'bitget'
  | 'binance'
  | 'safepal'
  | 'rainbow'
  | 'ledger'
  | 'tronlink'
  | 'exodus'
  | 'oneinch'
  | 'solflare'
  | 'uniswap'
  | 'any';

export interface WalletAppInfo {
  id: WalletProviderId;
  name: string;
  badge: string;
  color: string;
  logo: ImageSourcePropType;
  subtitle: string;
  chains: Network[];
  scheme: string;
  wcDeepLink: (uri: string) => string;
}

/** 15+ popular market wallets with bundled official PNG logos + universal WalletConnect v2 (300+ wallets) */
export const WALLET_APPS: WalletAppInfo[] = [
  {
    id: 'trust',
    name: 'Trust Wallet',
    badge: 'TW',
    color: '#0500FF',
    logo: require('../../assets/wallets/trust.png'),
    subtitle: 'BSC · TRON · Solana · Bitcoin',
    chains: ['BSC', 'TRON', 'SOL', 'BTC'],
    scheme: 'trust://',
    wcDeepLink: (uri) => `trust://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'metamask',
    name: 'MetaMask',
    badge: 'MM',
    color: '#F6851B',
    logo: require('../../assets/wallets/metamask.png'),
    subtitle: 'BNB Smart Chain · EVM Tokens',
    chains: ['BSC'],
    scheme: 'metamask://',
    wcDeepLink: (uri) => `metamask://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'phantom',
    name: 'Phantom',
    badge: 'PH',
    color: '#7C3AED',
    logo: require('../../assets/wallets/phantom.png'),
    subtitle: 'Solana · EVM · Bitcoin',
    chains: ['SOL', 'BSC', 'BTC'],
    scheme: 'phantom://',
    wcDeepLink: (uri) => `phantom://ul/v1/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'coinbase',
    name: 'Coinbase Wallet',
    badge: 'CB',
    color: '#0052FF',
    logo: require('../../assets/wallets/coinbase.png'),
    subtitle: 'BSC · Solana · Bitcoin',
    chains: ['BSC', 'SOL', 'BTC'],
    scheme: 'cbwallet://',
    wcDeepLink: (uri) => `cbwallet://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'okx',
    name: 'OKX Wallet',
    badge: 'OKX',
    color: '#111827',
    logo: require('../../assets/wallets/okx.png'),
    subtitle: 'BSC · TRON · Solana · Bitcoin',
    chains: ['BSC', 'TRON', 'SOL', 'BTC'],
    scheme: 'okx://',
    wcDeepLink: (uri) => `okx://wallet/dapp/details?dappUrl=${encodeURIComponent(uri)}`,
  },
  {
    id: 'bitget',
    name: 'Bitget Wallet',
    badge: 'BG',
    color: '#00D4E5',
    logo: require('../../assets/wallets/bitget.png'),
    subtitle: 'BSC · TRON · Solana · Bitcoin',
    chains: ['BSC', 'TRON', 'SOL', 'BTC'],
    scheme: 'bitkeep://',
    wcDeepLink: (uri) => `bitkeep://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'binance',
    name: 'Binance Web3 Wallet',
    badge: 'BN',
    color: '#F0B90B',
    logo: require('../../assets/wallets/binance.png'),
    subtitle: 'BSC · TRON · Solana · Bitcoin',
    chains: ['BSC', 'TRON', 'SOL', 'BTC'],
    scheme: 'bnc://',
    wcDeepLink: (uri) => `bnc://app.binance.com/cedefi/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'safepal',
    name: 'SafePal',
    badge: 'SP',
    color: '#4F46E5',
    logo: require('../../assets/wallets/safepal.png'),
    subtitle: 'BSC · TRON · Solana · Bitcoin',
    chains: ['BSC', 'TRON', 'SOL', 'BTC'],
    scheme: 'safepalwallet://',
    wcDeepLink: (uri) => `safepalwallet://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'tronlink',
    name: 'TronLink',
    badge: 'TL',
    color: '#EB0029',
    logo: require('../../assets/wallets/tronlink.png'),
    subtitle: 'TRON · USDT TRC-20',
    chains: ['TRON'],
    scheme: 'tronlinkoutside://',
    wcDeepLink: (uri) => `tronlinkoutside://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'rainbow',
    name: 'Rainbow',
    badge: 'RB',
    color: '#001E59',
    logo: require('../../assets/wallets/rainbow.png'),
    subtitle: 'BNB Smart Chain · EVM',
    chains: ['BSC'],
    scheme: 'rainbow://',
    wcDeepLink: (uri) => `rainbow://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'ledger',
    name: 'Ledger Live',
    badge: 'LL',
    color: '#1F2937',
    logo: require('../../assets/wallets/ledger.png'),
    subtitle: 'Hardware Security · Multi-Chain',
    chains: ['BSC', 'SOL', 'BTC', 'TRON'],
    scheme: 'ledgerlive://',
    wcDeepLink: (uri) => `ledgerlive://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'solflare',
    name: 'Solflare',
    badge: 'SF',
    color: '#FC7227',
    logo: require('../../assets/wallets/solflare.png'),
    subtitle: 'Solana · SOL & SPL Tokens',
    chains: ['SOL'],
    scheme: 'solflare://',
    wcDeepLink: (uri) => `solflare://ul/v1/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'exodus',
    name: 'Exodus',
    badge: 'EX',
    color: '#6366F1',
    logo: require('../../assets/wallets/exodus.png'),
    subtitle: 'BSC · Solana · Bitcoin',
    chains: ['BSC', 'SOL', 'BTC'],
    scheme: 'exodus://',
    wcDeepLink: (uri) => `exodus://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'oneinch',
    name: '1inch Wallet',
    badge: '1i',
    color: '#0F172A',
    logo: require('../../assets/wallets/oneinch.png'),
    subtitle: 'BNB Smart Chain · DeFi',
    chains: ['BSC'],
    scheme: 'oneinch://',
    wcDeepLink: (uri) => `oneinch://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'uniswap',
    name: 'Uniswap Wallet',
    badge: 'UN',
    color: '#FF007A',
    logo: require('../../assets/wallets/uniswap.png'),
    subtitle: 'BNB Smart Chain · EVM',
    chains: ['BSC'],
    scheme: 'uniswap://',
    wcDeepLink: (uri) => `uniswap://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    id: 'any',
    name: 'All 300+ WalletConnect Wallets',
    badge: 'WC',
    color: '#3B99FC',
    logo: require('../../assets/wallets/walletconnect.png'),
    subtitle: 'Open system WalletConnect chooser',
    chains: ['BSC', 'TRON', 'SOL'],
    scheme: 'wc:',
    wcDeepLink: (uri) => uri,
  },
];

export const WC_PROJECT_ID = (process.env.EXPO_PUBLIC_WC_PROJECT_ID ?? '').trim();
const IS_MAINNET = (process.env.EXPO_PUBLIC_NETWORK ?? 'testnet') === 'mainnet';
const PROVIDER_KEY = 'cpay_wc_provider';

const BSC_CAIP2 = IS_MAINNET ? 'eip155:56' : 'eip155:97';
const SOL_CAIP2 = IS_MAINNET ? 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' : 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
const TRON_CAIP2 = IS_MAINNET ? 'tron:0x2b6653dc' : 'tron:0xcd8690dc';

let clientPromise: Promise<SignClient> | null = null;

/**
 * Proper IKeyValueStorage adapter for @walletconnect/sign-client on React Native (Hermes).
 * Passing raw AsyncStorage directly crashes with "Cannot convert null value to object"
 * because AsyncStorage returns `null` (not `undefined`) and does not JSON-parse values
 * or implement `getKeys` / `getEntries`.
 */
const WC_PREFIX = 'wc_kv:';
const wcStorage = {
  async getKeys(): Promise<string[]> {
    const all = await AsyncStorage.getAllKeys();
    return all.filter((k) => k.startsWith(WC_PREFIX)).map((k) => k.slice(WC_PREFIX.length));
  },
  async getEntries<T = any>(): Promise<[string, T][]> {
    const keys = await this.getKeys();
    if (!keys.length) return [];
    const values = await Promise.all(keys.map((k) => AsyncStorage.getItem(WC_PREFIX + k)));
    const out: [string, T][] = [];
    for (let i = 0; i < keys.length; i++) {
      const raw = values[i];
      if (raw === null || raw === undefined) continue;
      const key = keys[i];
      try {
        out.push([key, JSON.parse(raw) as T]);
      } catch {
        out.push([key, raw as unknown as T]);
      }
    }
    return out;
  },
  async getItem<T = any>(key: string): Promise<T | undefined> {
    const raw = await AsyncStorage.getItem(WC_PREFIX + key);
    if (raw === null || raw === undefined) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  },
  async setItem<T = any>(key: string, value: T): Promise<void> {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    await AsyncStorage.setItem(WC_PREFIX + key, str);
  },
  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(WC_PREFIX + key);
  },
};

export function hasWalletConnectProjectId(): boolean {
  return WC_PROJECT_ID.length >= 16;
}

async function getSignClient(): Promise<SignClient> {
  if (!hasWalletConnectProjectId()) {
    throw new Error(
      'Set EXPO_PUBLIC_WC_PROJECT_ID in mobile/.env (free at cloud.reown.com) to enable live WalletConnect v2 pairing.',
    );
  }
  if (!clientPromise) {
    clientPromise = SignClient.init({
      projectId: WC_PROJECT_ID,
      metadata: {
        name: 'CryptoPe',
        description: 'Self-custody crypto payments',
        url: 'https://cryptopefinal.onrender.com',
        icons: ['https://cryptopefinal.onrender.com/favicon.ico'],
        redirect: {
          native: 'cpay://',
          universal: 'https://cryptopefinal.onrender.com',
        },
      },
      storage: wcStorage,
    }).catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

export async function getActiveSession(): Promise<SessionTypes.Struct | null> {
  if (!hasWalletConnectProjectId()) return null;
  try {
    const client = await getSignClient();
    const sessions = client.session.getAll();
    return sessions.length ? sessions[sessions.length - 1] : null;
  } catch {
    return null;
  }
}

export async function getSavedWalletProvider(): Promise<WalletProviderId> {
  const v = await AsyncStorage.getItem(PROVIDER_KEY);
  return (v as WalletProviderId) || 'trust';
}

function parseSessionAccounts(session: SessionTypes.Struct, provider: WalletProviderId): { chain: Network; address: string; walletProvider: string }[] {
  const found = new Map<Network, string>();
  const allAccounts: string[] = [];
  for (const ns of Object.values(session.namespaces)) {
    if (ns?.accounts) allAccounts.push(...ns.accounts);
  }
  for (const acc of allAccounts) {
    const parts = acc.split(':');
    if (parts.length < 3) continue;
    const [ns, , address] = parts;
    if (ns === 'eip155' && !found.has('BSC')) found.set('BSC', address);
    if (ns === 'solana' && !found.has('SOL')) found.set('SOL', address);
    if (ns === 'tron' && !found.has('TRON')) found.set('TRON', address);
  }
  return Array.from(found.entries()).map(([chain, address]) => ({
    chain,
    address,
    walletProvider: provider,
  }));
}

export async function connectWallet(provider: WalletProviderId): Promise<{
  accounts: { chain: Network; address: string; walletProvider: string }[];
  walletName: string;
}> {
  const app = WALLET_APPS.find((w) => w.id === provider) ?? WALLET_APPS[0];

  // On Web browsers, support direct MetaMask / Trust / OKX / Coinbase (window.ethereum) & Phantom (window.solana) extensions
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const w = window as any;
    if (provider === 'phantom' && w.solana?.isPhantom) {
      const resp = await w.solana.connect();
      const addr = resp?.publicKey?.toString?.();
      if (!addr) throw new Error('Phantom connection cancelled');
      await AsyncStorage.setItem(PROVIDER_KEY, provider);
      return { accounts: [{ chain: 'SOL', address: addr, walletProvider: provider }], walletName: 'Phantom' };
    }
    if (w.ethereum?.request) {
      const accs: string[] = await w.ethereum.request({ method: 'eth_requestAccounts' });
      if (!accs?.length) throw new Error('No wallet account shared');
      await AsyncStorage.setItem(PROVIDER_KEY, provider);
      return {
        accounts: [{ chain: 'BSC', address: accs[0], walletProvider: provider }],
        walletName: app.name,
      };
    }
    throw new Error('Install the MetaMask, Trust Wallet, or Phantom browser extension, or paste your public wallet address below.');
  }

  const client = await getSignClient();

  const UNIVERSAL_WC: Partial<Record<WalletProviderId, (uri: string) => string>> = {
    trust: (u) => `https://link.trustwallet.com/wc?uri=${encodeURIComponent(u)}`,
    metamask: (u) => `https://metamask.app.link/wc?uri=${encodeURIComponent(u)}`,
    phantom: (u) => `https://phantom.app/ul/v1/wc?uri=${encodeURIComponent(u)}`,
    coinbase: (u) => `https://go.cb-w.com/wc?uri=${encodeURIComponent(u)}`,
    binance: (u) => `https://app.binance.com/cedefi/wc?uri=${encodeURIComponent(u)}`,
    okx: (u) => `https://www.okx.com/download?appendQuery=true&deeplink=${encodeURIComponent(`okx://wallet/dapp/details?dappUrl=${encodeURIComponent(u)}`)}`,
    bitget: (u) => `https://bkcode.vip/wc?uri=${encodeURIComponent(u)}`,
    safepal: (u) => `https://link.safepal.io/wc?uri=${encodeURIComponent(u)}`,
    rainbow: (u) => `https://rnbwapp.com/wc?uri=${encodeURIComponent(u)}`,
  };

  const { uri, approval } = await client.connect({
    optionalNamespaces: {
      eip155: {
        methods: ['eth_sendTransaction', 'personal_sign', 'eth_signTypedData'],
        chains: [BSC_CAIP2, 'eip155:1'],
        events: ['chainChanged', 'accountsChanged'],
      },
      solana: {
        methods: ['solana_signAndSendTransaction', 'solana_signTransaction'],
        chains: [SOL_CAIP2],
        events: [],
      },
      tron: {
        methods: ['tron_signTransaction'],
        chains: [TRON_CAIP2],
        events: [],
      },
    },
  });

  if (uri) {
    const deep = app.wcDeepLink(uri);
    const universal = UNIVERSAL_WC[provider]?.(uri);
    let opened = false;
    for (const candidate of [deep, universal, uri].filter(Boolean) as string[]) {
      try {
        await Linking.openURL(candidate);
        opened = true;
        break;
      } catch {
        // try next fallback URI
      }
    }
    if (!opened) {
      throw new Error(`Could not open ${app.name}. Make sure ${app.name} is installed, or paste your public wallet address below.`);
    }
  }

  const session = await Promise.race([
    approval(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out waiting for ${app.name} approval. Open ${app.name} and tap Approve, or link your public address below.`)), 90000),
    ),
  ]);
  await AsyncStorage.setItem(PROVIDER_KEY, provider);
  const accounts = parseSessionAccounts(session, provider);
  if (!accounts.length) {
    throw new Error('Wallet connected, but no supported accounts (BSC, SOL, TRON) were shared.');
  }
  return {
    accounts,
    walletName: session.peer?.metadata?.name || app.name,
  };
}

export async function disconnectWalletConnect(): Promise<void> {
  const session = await getActiveSession();
  if (!session) return;
  const client = await getSignClient();
  await client.disconnect({
    topic: session.topic,
    reason: { code: 6000, message: 'User disconnected' },
  });
}

async function openWalletAppForApproval(provider: WalletProviderId, session?: SessionTypes.Struct | null) {
  const candidates: string[] = [];
  const nativeRedirect = session?.peer?.metadata?.redirect?.native;
  const universalRedirect = session?.peer?.metadata?.redirect?.universal;
  if (nativeRedirect) candidates.push(nativeRedirect);

  const app = WALLET_APPS.find((w) => w.id === provider);
  if (app && app.id !== 'any') {
    if (provider === 'binance') {
      candidates.push('bnc://app.binance.com/cedefi', 'bnc://');
    } else {
      candidates.push(app.scheme);
    }
  }
  if (universalRedirect) candidates.push(universalRedirect);

  for (const url of candidates) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // try next candidate
    }
  }
}

export async function requestWalletApproval(
  req: UnsignedWalletRequest,
  preferredProvider?: string,
): Promise<{ mode: 'walletconnect' | 'deeplink'; txHash?: string }> {
  const provider = ((preferredProvider as WalletProviderId) || (await getSavedWalletProvider())) as WalletProviderId;
  const app = WALLET_APPS.find((w) => w.id === provider) ?? WALLET_APPS[0];

  // On Web browsers, approve EVM transactions directly via injected wallet extension (MetaMask / Trust / OKX)
  if (Platform.OS === 'web' && typeof window !== 'undefined' && req.kind === 'evm') {
    const eth = (window as any).ethereum;
    if (eth?.request) {
      try {
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x38' }] });
      } catch {
        /* user may already be on BSC or approve switch in wallet */
      }
      const txHash: string = await eth.request({
        method: 'eth_sendTransaction',
        params: [req.tx],
      });
      return { mode: 'walletconnect', txHash };
    }
  }

  if (req.kind === 'bitcoin') {
    const canBtc = await Linking.canOpenURL(req.deepLinks.bitcoin).catch(() => false);
    if (canBtc) {
      await Linking.openURL(req.deepLinks.bitcoin);
      return { mode: 'deeplink' };
    }
    throw new Error('No Bitcoin wallet app installed to sign this BTC transaction.');
  }

  if (!hasWalletConnectProjectId()) {
    throw new Error('WalletConnect is not configured. Please update the app.');
  }

  // Use existing live WalletConnect v2 session; verify it's actually alive via ping (2.5s timeout),
  // otherwise cleanly disconnect stale session and auto-reconnect to the user's connected wallet!
  const client = await getSignClient();
  let session = await getActiveSession();
  const hasNeededNamespace = (s: SessionTypes.Struct | null) =>
    Boolean(
      s &&
        ((req.kind === 'evm' && s.namespaces.eip155) ||
          (req.kind === 'solana' && s.namespaces.solana) ||
          (req.kind === 'tron' && s.namespaces.tron)),
    );

  if (session && hasNeededNamespace(session)) {
    const alive = await Promise.race([
      client.ping({ topic: session.topic }).then(() => true).catch(() => false),
      new Promise<boolean>((r) => setTimeout(() => r(false), 2500)),
    ]);
    if (!alive) {
      await client.disconnect({ topic: session.topic, reason: { code: 6000, message: 'Stale session' } }).catch(() => undefined);
      session = null;
    }
  }

  if (!hasNeededNamespace(session)) {
    await connectWallet(provider);
    session = await getActiveSession();
  }

  if (!session || !hasNeededNamespace(session)) {
    throw new Error(
      `${app.name} session is not active for this network. Please reconnect ${app.name} in Wallets and try again.`,
    );
  }

  const withTimeout = <T,>(p: Promise<T>, ms = 60000): Promise<T> =>
    Promise.race([
      p,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`${app.name} did not respond in time. Please try again or reconnect your wallet.`)), ms),
      ),
    ]);

  if (req.kind === 'evm' && session.namespaces.eip155) {
    // Ensure we request on a chainId approved in the active session (default BSC eip155:56)
    const approvedChains = session.namespaces.eip155.chains ?? [];
    const targetChain = approvedChains.includes(req.caip2) ? req.caip2 : approvedChains[0] ?? req.caip2;
    const promise = client.request<string>({
      topic: session.topic,
      chainId: targetChain,
      request: { method: 'eth_sendTransaction', params: [req.tx] },
    });
    await openWalletAppForApproval(provider, session);
    const txHash = await withTimeout(promise);
    return { mode: 'walletconnect', txHash };
  }

  if (req.kind === 'solana' && session.namespaces.solana) {
    const promise = client.request<{ signature?: string } | string>({
      topic: session.topic,
      chainId: req.caip2,
      request: { method: 'solana_signAndSendTransaction', params: { transaction: req.transaction } },
    });
    await openWalletAppForApproval(provider, session);
    const res = await withTimeout(promise);
    const txHash = typeof res === 'string' ? res : res?.signature;
    return { mode: 'walletconnect', txHash };
  }

  if (req.kind === 'tron' && session.namespaces.tron && req.unsignedTx) {
    const promise = client.request<{ txID?: string; result?: { txID?: string } }>({
      topic: session.topic,
      chainId: req.caip2,
      request: { method: 'tron_signTransaction', params: { address: req.from, transaction: { transaction: req.unsignedTx } } },
    });
    await openWalletAppForApproval(provider, session);
    const res = await withTimeout(promise);
    const txHash = res?.txID ?? res?.result?.txID;
    return { mode: 'walletconnect', txHash };
  }

  throw new Error(`${app.name} did not approve this network. Please reconnect ${app.name} in Wallets.`);
}
