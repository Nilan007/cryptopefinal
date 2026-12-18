import 'react-native-get-random-values';
import { Linking } from 'react-native';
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
  logo: string;
  subtitle: string;
  chains: Network[];
  scheme: string;
  wcDeepLink: (uri: string) => string;
}

/** 15+ popular market wallets with official logos + universal WalletConnect v2 (300+ wallets) */
export const WALLET_APPS: WalletAppInfo[] = [
  {
    id: 'trust',
    name: 'Trust Wallet',
    badge: 'TW',
    color: '#0500FF',
    logo: 'https://assets.coingecko.com/coins/images/11085/large/Trust.png',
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
    logo: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/36/MetaMask_Fox.svg/240px-MetaMask_Fox.svg.png',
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
    logo: 'https://mintlify.s3-us-west-1.amazonaws.com/phantom-e50e2e68/images/logo-icon.png',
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
    logo: 'https://assets.coingecko.com/markets/images/23/large/Coinbase_Coin_Primary.png',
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
    logo: 'https://assets.coingecko.com/coins/images/4463/large/WeChat_Image_20220118095654.png',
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
    logo: 'https://assets.coingecko.com/coins/images/11610/large/icon_colour.png',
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
    logo: 'https://assets.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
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
    logo: 'https://assets.coingecko.com/coins/images/13905/large/sfp.png',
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
    logo: 'https://assets.coingecko.com/coins/images/1094/large/tron-logo.png',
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
    logo: 'https://avatars.githubusercontent.com/u/48327834?s=200&v=4',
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
    logo: 'https://avatars.githubusercontent.com/u/9784193?s=200&v=4',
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
    logo: 'https://avatars.githubusercontent.com/u/89903469?s=200&v=4',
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
    logo: 'https://avatars.githubusercontent.com/u/17033638?s=200&v=4',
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
    logo: 'https://assets.coingecko.com/coins/images/13469/large/1inch-token.png',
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
    logo: 'https://assets.coingecko.com/coins/images/12504/large/uniswap-logo.png',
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
    logo: 'https://avatars.githubusercontent.com/u/37784886?s=200&v=4',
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
        url: 'https://cryptope.app',
        icons: ['https://cryptope.app/icon.png'],
      },
      storage: AsyncStorage as any,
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
  const client = await getSignClient();
  const app = WALLET_APPS.find((w) => w.id === provider) ?? WALLET_APPS[0];

  const { uri, approval } = await client.connect({
    optionalNamespaces: {
      eip155: {
        methods: ['eth_sendTransaction', 'personal_sign'],
        chains: [BSC_CAIP2],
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
    const canOpen = await Linking.canOpenURL(deep).catch(() => false);
    await Linking.openURL(canOpen ? deep : uri);
  }

  const session = await approval();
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

async function openWalletAppForApproval(provider: WalletProviderId) {
  const app = WALLET_APPS.find((w) => w.id === provider);
  if (!app || app.id === 'any') return;
  const ok = await Linking.canOpenURL(app.scheme).catch(() => false);
  if (ok) Linking.openURL(app.scheme).catch(() => undefined);
}

export async function requestWalletApproval(
  req: UnsignedWalletRequest,
  preferredProvider?: string,
): Promise<{ mode: 'walletconnect' | 'deeplink'; txHash?: string }> {
  const provider = ((preferredProvider as WalletProviderId) || (await getSavedWalletProvider())) as WalletProviderId;

  if (req.kind === 'bitcoin') {
    const canBtc = await Linking.canOpenURL(req.deepLinks.bitcoin).catch(() => false);
    await Linking.openURL(canBtc ? req.deepLinks.bitcoin : req.deepLinks.trust);
    return { mode: 'deeplink' };
  }

  const session = await getActiveSession();
  if (session && hasWalletConnectProjectId()) {
    const client = await getSignClient();

    if (req.kind === 'evm' && session.namespaces.eip155) {
      const promise = client.request<string>({
        topic: session.topic,
        chainId: req.caip2,
        request: { method: 'eth_sendTransaction', params: [req.tx] },
      });
      await openWalletAppForApproval(provider);
      const txHash = await promise;
      return { mode: 'walletconnect', txHash };
    }

    if (req.kind === 'solana' && session.namespaces.solana) {
      const promise = client.request<{ signature?: string } | string>({
        topic: session.topic,
        chainId: req.caip2,
        request: { method: 'solana_signAndSendTransaction', params: { transaction: req.transaction } },
      });
      await openWalletAppForApproval(provider);
      const res = await promise;
      const txHash = typeof res === 'string' ? res : res?.signature;
      return { mode: 'walletconnect', txHash };
    }

    if (req.kind === 'tron' && session.namespaces.tron && req.unsignedTx) {
      const promise = client.request<{ txID?: string; result?: { txID?: string } }>({
        topic: session.topic,
        chainId: req.caip2,
        request: { method: 'tron_signTransaction', params: { address: req.from, transaction: { transaction: req.unsignedTx } } },
      });
      await openWalletAppForApproval(provider);
      const res = await promise;
      const txHash = res?.txID ?? res?.result?.txID;
      return { mode: 'walletconnect', txHash };
    }
  }

  if (req.kind === 'evm') {
    const url = provider === 'metamask' ? req.deepLinks.metamask : req.deepLinks.trust;
    await Linking.openURL(url);
    return { mode: 'deeplink' };
  }
  if (req.kind === 'solana') {
    const url = provider === 'phantom' ? req.deepLinks.phantom : req.deepLinks.trust;
    await Linking.openURL(url);
    return { mode: 'deeplink' };
  }
  if (req.kind === 'tron') {
    await Linking.openURL(req.deepLinks.trust);
    return { mode: 'deeplink' };
  }

  throw new Error('No connected wallet available for this network');
}
