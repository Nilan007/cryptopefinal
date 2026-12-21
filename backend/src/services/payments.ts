import { ethers } from 'ethers';
import { adapter, detectChains } from '../chains';
import { buildUnsignedTransfer, UnsignedWalletRequest } from '../chains/unsigned';
import { config } from '../config';
import { ASSET_CHAINS, Asset, Chain, assetHuman, assetUnits, isAsset, isChain } from '../lib/assets';
import { one, q } from '../lib/db';
import { badRequest, notFound } from '../lib/errors';
import { getInrPrices } from '../lib/prices';
import { normalizePhone } from './auth';
import { fullPayId, parsePayId } from './users';
import { getLinkedWalletMap, WalletSlot } from './wallet';

export type Recipient =
  | {
      kind: 'user';
      userId: string;
      payId: string | null;
      name: string | null;
      via: 'payId' | 'phone' | 'address';
      linkedChains: Chain[];
      addresses: Partial<Record<Chain, string>>;
    }
  | { kind: 'external'; address: string; chains: Chain[] };

async function loadUserLinkedAddresses(userId: string): Promise<{ linkedChains: Chain[]; addresses: Partial<Record<Chain, string>> }> {
  const rows = await q<{ chain: Chain; address: string }>('SELECT chain, address FROM linked_wallets WHERE user_id = $1 ORDER BY chain', [userId]);
  const addresses: Partial<Record<Chain, string>> = {};
  const linkedChains: Chain[] = [];
  for (const r of rows) {
    addresses[r.chain] = r.address;
    linkedChains.push(r.chain);
  }
  return { linkedChains, addresses };
}

/** Resolve Pay ID, phone number, or raw blockchain address -> recipient + their linked on-chain wallet addresses. */
export async function resolveRecipient(input: string, requesterId: string): Promise<Recipient> {
  const raw = input.trim();
  if (!raw) throw badRequest('INVALID_RECIPIENT', 'Enter a Pay ID, phone number or wallet address');

  // 1. Blockchain address?
  const chains = raw.length >= 25 ? detectChains(raw) : [];
  if (chains.length) {
    const chain = chains[0];
    const normalized = adapter(chain).normalizeAddress(raw);
    const owner = await one(
      'SELECT u.id, u.pay_id, u.name FROM linked_wallets w JOIN users u ON u.id = w.user_id WHERE lower(w.address) = lower($1) AND u.status = $2 LIMIT 1',
      [normalized, 'ACTIVE'],
    );
    if (owner && owner.id !== requesterId) {
      const { linkedChains, addresses } = await loadUserLinkedAddresses(owner.id);
      return {
        kind: 'user',
        userId: owner.id,
        payId: owner.pay_id ? fullPayId(owner.pay_id) : null,
        name: owner.name,
        via: 'address',
        linkedChains,
        addresses,
      };
    }
    return { kind: 'external', address: normalized, chains };
  }

  // 2. Phone number?
  if (/^\+?[\d\s-]{10,16}$/.test(raw)) {
    const phone = normalizePhone(raw);
    const u = await one('SELECT id, pay_id, name FROM users WHERE phone = $1 AND status = $2', [phone, 'ACTIVE']);
    if (!u) throw notFound('No CryptoPay account found for this number');
    if (u.id === requesterId) throw badRequest('SELF_TRANSFER', 'You cannot pay yourself');
    const { linkedChains, addresses } = await loadUserLinkedAddresses(u.id);
    return {
      kind: 'user',
      userId: u.id,
      payId: u.pay_id ? fullPayId(u.pay_id) : null,
      name: u.name,
      via: 'phone',
      linkedChains,
      addresses,
    };
  }

  // 3. Pay ID
  const handle = parsePayId(raw);
  if (handle) {
    const u = await one('SELECT id, pay_id, name FROM users WHERE pay_id = $1 AND status = $2', [handle, 'ACTIVE']);
    if (!u) throw notFound('Pay ID not found');
    if (u.id === requesterId) throw badRequest('SELF_TRANSFER', 'You cannot pay yourself');
    const { linkedChains, addresses } = await loadUserLinkedAddresses(u.id);
    return {
      kind: 'user',
      userId: u.id,
      payId: fullPayId(u.pay_id),
      name: u.name,
      via: 'payId',
      linkedChains,
      addresses,
    };
  }

  throw badRequest('INVALID_RECIPIENT', 'Not a valid Pay ID, phone number or wallet address');
}

export interface PayInput {
  to: string;
  asset: string;
  chain?: string;
  amount: string;
  note?: string;
  walletSlot?: WalletSlot;
}

interface Plan {
  recipient: Recipient;
  asset: Asset;
  chain: Chain;
  toAddress: string;
  amount: bigint;
}

async function plan(userId: string, input: PayInput): Promise<Plan> {
  if (!isAsset(input.asset)) throw badRequest('INVALID_ASSET', 'Unsupported asset');
  const asset = input.asset;
  const amount = assetUnits(asset, input.amount);
  if (amount <= 0n) throw badRequest('INVALID_AMOUNT', 'Amount must be greater than 0');

  const recipient = await resolveRecipient(input.to, userId);
  const allowed = ASSET_CHAINS[asset];

  if (recipient.kind === 'user') {
    if (recipient.userId === userId) throw badRequest('SELF_TRANSFER', 'You cannot pay yourself');
    const recipientChains = allowed.filter((c) => Boolean(recipient.addresses[c]));
    if (!recipientChains.length) {
      throw badRequest(
        'RECIPIENT_NO_WALLET',
        `${recipient.payId ?? 'This user'} hasn't linked a ${allowed.join(' / ')} wallet yet.`,
      );
    }
    let chain: Chain | undefined;
    if (input.chain) {
      if (!isChain(input.chain)) throw badRequest('INVALID_NETWORK', 'Invalid network');
      chain = input.chain;
    } else {
      chain = recipientChains[0];
    }
    if (!recipient.addresses[chain] || !allowed.includes(chain)) {
      throw badRequest(
        'NETWORK_MISMATCH',
        `${recipient.payId ?? 'Recipient'} only linked ${recipientChains.join(', ')} for ${asset}.`,
      );
    }
    return { recipient, asset, chain, toAddress: recipient.addresses[chain]!, amount };
  }

  // External address
  let chain: Chain | undefined;
  if (input.chain) {
    if (!isChain(input.chain)) throw badRequest('INVALID_NETWORK', 'Invalid network');
    chain = input.chain;
  } else {
    chain = recipient.chains.find((c) => allowed.includes(c));
  }
  if (!chain || !allowed.includes(chain) || !recipient.chains.includes(chain)) {
    throw badRequest(
      'NETWORK_MISMATCH',
      `This address cannot receive ${asset}. ${asset} is supported on: ${allowed.join(', ')}.`,
    );
  }
  return { recipient, asset, chain, toAddress: recipient.address, amount };
}

export async function quote(userId: string, input: PayInput) {
  const p = await plan(userId, input);
  const prices = await getInrPrices();
  const amountHuman = assetHuman(p.asset, p.amount);
  const inrValue = Math.round(Number(amountHuman) * prices[p.asset] * 100) / 100;
  return {
    recipient:
      p.recipient.kind === 'user'
        ? { kind: 'user' as const, payId: p.recipient.payId, name: p.recipient.name, address: p.toAddress }
        : { kind: 'external' as const, address: p.toAddress },
    asset: p.asset,
    network: p.chain,
    amount: amountHuman,
    inrValue,
    fee: '0',
    total: amountHuman,
    speed: 'Direct wallet-to-wallet (paid via your connected wallet)',
  };
}

/**
 * Prepares an unsigned blockchain transaction for the user's connected wallet
 * (Trust Wallet / MetaMask / Phantom / Bitcoin wallet) to pop up and approve.
 */
export async function preparePayment(
  userId: string,
  input: PayInput,
): Promise<{
  quote: Awaited<ReturnType<typeof quote>>;
  senderWallet: { address: string; walletProvider: string; walletSlot: WalletSlot; label: string | null } | null;
  walletRequest: UnsignedWalletRequest;
}> {
  const p = await plan(userId, input);
  const qView = await quote(userId, input);
  const senderWallets = await getLinkedWalletMap(userId, input.walletSlot);
  const sender = senderWallets[p.chain];

  if (!sender && p.chain !== 'BTC') {
    throw badRequest(
      'WALLET_NOT_LINKED',
      input.walletSlot
        ? `Wallet ${input.walletSlot} does not have a ${p.chain} address linked yet. Link ${p.chain} to Wallet ${input.walletSlot} or choose another wallet.`
        : `Link your ${p.chain} wallet first (Trust Wallet, MetaMask, or Phantom) to pay with ${p.asset}.`,
    );
  }

  const walletRequest = await buildUnsignedTransfer({
    chain: p.chain,
    asset: p.asset,
    fromAddress: sender?.address ?? p.toAddress,
    toAddress: p.toAddress,
    amount: p.amount,
    note: input.note,
  });

  return {
    quote: qView,
    senderWallet: sender
      ? { address: sender.address, walletProvider: sender.walletProvider, walletSlot: sender.walletSlot, label: sender.label }
      : null,
    walletRequest,
  };
}

/**
 * Records a direct non-custodial payment AFTER the user approved & broadcast it in their wallet.
 */
export async function recordDirectPayment(
  userId: string,
  input: {
    to: string;
    asset: string;
    network: string;
    amount: string;
    note?: string;
    txHash?: string;
    fromAddress?: string;
    toAddress?: string;
    walletSlot?: WalletSlot;
    idempotencyKey?: string;
  },
) {
  if (!isAsset(input.asset)) throw badRequest('INVALID_ASSET', 'Unsupported asset');
  if (!isChain(input.network)) throw badRequest('INVALID_NETWORK', 'Invalid network');
  const asset = input.asset;
  const chain = input.network;
  const amount = assetUnits(asset, input.amount);
  if (amount <= 0n) throw badRequest('INVALID_AMOUNT', 'Amount must be greater than 0');

  if (input.idempotencyKey) {
    const existing = await one('SELECT id FROM transactions WHERE from_user_id = $1 AND idempotency_key = $2', [
      userId,
      input.idempotencyKey,
    ]);
    if (existing) return getTransaction(userId, existing.id);
  }

  let toUserId: string | null = null;
  let toAddress = input.toAddress?.trim() || null;
  try {
    const rec = await resolveRecipient(input.to, userId);
    if (rec.kind === 'user') {
      toUserId = rec.userId;
      if (!toAddress && rec.addresses[chain]) toAddress = rec.addresses[chain]!;
    } else if (!toAddress) {
      toAddress = rec.address;
    }
  } catch {
    // Allow recording even if `to` was already a raw address
  }

  const senderWallets = await getLinkedWalletMap(userId, input.walletSlot);
  const fromAddress = input.fromAddress?.trim() || senderWallets[chain]?.address || null;
  const status = input.txHash ? 'BROADCAST' : 'PENDING';
  const note = input.note?.trim().slice(0, 100) || null;

  const row = await one<{ id: string }>(
    `INSERT INTO transactions (type, status, asset, chain, amount, fee, from_user_id, to_user_id, to_address, from_address, tx_hash, note, idempotency_key)
     VALUES ('DIRECT', $1, $2, $3, $4, 0, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      status,
      asset,
      chain,
      amount.toString(),
      userId,
      toUserId,
      toAddress,
      fromAddress,
      input.txHash?.trim() || null,
      note,
      input.idempotencyKey || null,
    ],
  );

  return getTransaction(userId, row!.id);
}

const TX_SELECT = `
  SELECT t.*, fu.pay_id AS from_pay_id, fu.name AS from_name, fu.country_code AS from_country,
         tu.pay_id AS to_pay_id, tu.name AS to_name, tu.country_code AS to_country
    FROM transactions t
    LEFT JOIN users fu ON fu.id = t.from_user_id
    LEFT JOIN users tu ON tu.id = t.to_user_id`;

function formatCpayTxId(id: string, createdAt: string | Date): string {
  const d = new Date(createdAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const tail = id.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `CP${stamp}${tail}`;
}

function txView(userId: string, t: any, inrPrice?: number) {
  const outgoing = t.from_user_id === userId;
  const asset = t.asset as Asset;
  const amountHuman = assetHuman(asset, t.amount);
  const explorer = t.tx_hash && t.chain ? explorerUrl(t.chain, t.tx_hash) : null;
  const mappedStatus =
    t.status === 'SIGNED' ? 'TRANSFERRED' : t.status === 'BROADCAST' ? 'PROCESSING' : t.status;
  return {
    id: t.id,
    cpayTxId: formatCpayTxId(t.id, t.created_at),
    type: t.type,
    status: mappedStatus,
    rawStatus: t.status,
    direction: outgoing ? 'OUT' : 'IN',
    asset,
    network: t.chain,
    amount: amountHuman,
    inrValue: inrPrice !== undefined ? Math.round(Number(amountHuman) * inrPrice * 100) / 100 : null,
    fee: outgoing ? assetHuman(asset, t.fee) : '0',
    from: {
      payId: t.from_pay_id ? fullPayId(t.from_pay_id) : null,
      name: t.from_name ?? null,
      address: t.from_address ?? null,
      countryCode: t.from_country ?? null,
    },
    to: {
      payId: t.to_pay_id ? fullPayId(t.to_pay_id) : null,
      name: t.to_name ?? null,
      address: t.to_address ?? null,
      countryCode: t.to_country ?? null,
    },
    counterparty: outgoing
      ? t.to_user_id
        ? { kind: 'user', payId: t.to_pay_id ? fullPayId(t.to_pay_id) : null, name: t.to_name, address: t.to_address }
        : { kind: 'external', address: t.to_address }
      : t.from_user_id
        ? { kind: 'user', payId: t.from_pay_id ? fullPayId(t.from_pay_id) : null, name: t.from_name, address: t.from_address }
        : { kind: 'external', address: t.from_address },
    note: t.note,
    txHash: t.tx_hash,
    explorerUrl: explorer,
    error: outgoing && t.status === 'FAILED' ? t.error : null,
    createdAt: t.created_at,
  };
}

/** Read-only on-chain confirmation check for direct wallet-to-wallet transactions. */
async function refreshDirectStatus(t: any): Promise<any> {
  if (t.type !== 'DIRECT' || t.status !== 'BROADCAST' || !t.tx_hash || !t.chain) return t;
  try {
    const chain = t.chain as Chain;
    let nextStatus: 'COMPLETED' | 'FAILED' | null = null;
    if (chain === 'BSC') {
      const bsc = adapter('BSC') as any;
      const receipt = await bsc.provider.getTransactionReceipt(t.tx_hash);
      if (receipt) nextStatus = receipt.status === 1 ? 'COMPLETED' : 'FAILED';
    } else {
      const st = await adapter(chain).getTxStatus({ txHash: t.tx_hash, raw: '' });
      if (st === 'confirmed') nextStatus = 'COMPLETED';
      else if (st === 'failed' || st === 'dropped') nextStatus = 'FAILED';
    }
    if (nextStatus) {
      await q('UPDATE transactions SET status = $2, updated_at = now() WHERE id = $1', [t.id, nextStatus]);
      return { ...t, status: nextStatus };
    }
  } catch {
    // Ignore transient RPC errors during polling
  }
  return t;
}

export async function getTransaction(userId: string, id: string) {
  let t = await one(`${TX_SELECT} WHERE t.id = $1 AND (t.from_user_id = $2 OR t.to_user_id = $2)`, [id, userId]);
  if (!t) throw notFound('Transaction not found');
  t = await refreshDirectStatus(t);
  const prices = await getInrPrices().catch(() => null);
  return txView(userId, t, prices ? prices[t.asset as Asset] : undefined);
}

export async function listTransactions(userId: string, before?: string, limit = 30) {
  const [rows, prices] = await Promise.all([
    q(
      `${TX_SELECT}
        WHERE (t.from_user_id = $1 OR t.to_user_id = $1)
          AND ($2::timestamptz IS NULL OR t.created_at < $2::timestamptz)
        ORDER BY t.created_at DESC
        LIMIT $3`,
      [userId, before ?? null, Math.min(Math.max(limit, 1), 100)],
    ),
    getInrPrices().catch(() => null),
  ]);
  const items = rows.map((r) => txView(userId, r, prices ? prices[r.asset as Asset] : undefined));
  return { items, nextCursor: rows.length ? new Date(rows[rows.length - 1].created_at).toISOString() : null };
}

/** Chat-style payment thread between the current user and a specific CryptoPay user. */
export async function listTransactionsWithUser(userId: string, peerId: string) {
  const peer = await one<{ id: string; name: string | null; pay_id: string | null; phone: string }>(
    'SELECT id, name, pay_id, phone FROM users WHERE id = $1 AND status = $2',
    [peerId, 'ACTIVE'],
  );
  if (!peer) throw notFound('User not found');

  const [{ linkedChains, addresses }, rows, prices] = await Promise.all([
    loadUserLinkedAddresses(peerId),
    q(
      `${TX_SELECT}
        WHERE (t.from_user_id = $1 AND t.to_user_id = $2)
           OR (t.from_user_id = $2 AND t.to_user_id = $1)
        ORDER BY t.created_at ASC
        LIMIT 100`,
      [userId, peerId],
    ),
    getInrPrices().catch(() => null),
  ]);

  return {
    peer: {
      id: peer.id,
      name: peer.name ?? 'CryptoPay User',
      payId: peer.pay_id ? fullPayId(peer.pay_id) : null,
      phoneMasked: peer.phone.length > 4 ? `${peer.phone.slice(0, 3)} ••••• ${peer.phone.slice(-4)}` : peer.phone,
      networks: linkedChains,
      addresses,
    },
    items: rows.map((r) => txView(userId, r, prices ? prices[r.asset as Asset] : undefined)),
  };
}

export function explorerUrl(chain: Chain, hash: string) {
  switch (chain) {
    case 'BTC':
      return `https://mempool.space/tx/${hash}`;
    case 'BSC':
      return `https://bscscan.com/tx/${hash}`;
    case 'SOL':
      return `https://solscan.io/tx/${hash}`;
    case 'TRON':
      return `https://tronscan.org/#/transaction/${hash}`;
  }
}

const ERC20_TRANSFER_TOPIC = ethers.id('Transfer(address,address,uint256)');

/**
 * Automatically detects a recently broadcast on-chain payment (BSC USDT, BSC BNB, TRON USDT)
 * when Android suspends the WalletConnect WebSocket in background after the user approves in their wallet.
 */
export async function detectRecentOnChainPayment(
  userId: string,
  input: {
    asset: string;
    network: string;
    fromAddress: string;
    toAddress: string;
    amount: string;
  },
): Promise<{ found: boolean; txHash?: string }> {
  if (!isAsset(input.asset) || !isChain(input.network)) return { found: false };
  const from = input.fromAddress.trim();
  const to = input.toAddress.trim();
  if (!from || !to) return { found: false };

  const expectedUnits = assetUnits(input.asset, input.amount);
  const existingRows = await q<{ tx_hash: string }>(
    'SELECT tx_hash FROM transactions WHERE from_user_id = $1 AND tx_hash IS NOT NULL ORDER BY created_at DESC LIMIT 30',
    [userId],
  );
  const knownHashes = new Set(existingRows.map((r) => r.tx_hash.toLowerCase()));

  try {
    if (input.network === 'BSC' && ethers.isAddress(from) && ethers.isAddress(to)) {
      const bsc = adapter('BSC') as any;
      const latest: number = await bsc.provider.getBlockNumber();
      const fromBlock = Math.max(0, latest - 45);

      if (input.asset === 'USDT') {
        const logs = await bsc.provider.getLogs({
          address: config.BSC_USDT_CONTRACT,
          fromBlock,
          toBlock: latest,
          topics: [
            ERC20_TRANSFER_TOPIC,
            ethers.zeroPadValue(from.toLowerCase(), 32),
            ethers.zeroPadValue(to.toLowerCase(), 32),
          ],
        });
        for (let i = logs.length - 1; i >= 0; i--) {
          const log = logs[i];
          if (!log.transactionHash || knownHashes.has(log.transactionHash.toLowerCase())) continue;
          const val = BigInt(log.data);
          if (val === expectedUnits) {
            return { found: true, txHash: log.transactionHash };
          }
        }
      } else if (input.asset === 'BNB') {
        // Scan last 12 BSC blocks (~36 seconds) for matching native BNB transfer
        const scanFrom = Math.max(0, latest - 12);
        for (let b = latest; b >= scanFrom; b--) {
          const blk = await bsc.provider.getBlock(b, true).catch(() => null);
          const txs = blk?.prefetchedTransactions ?? [];
          for (const t of txs) {
            if (!t?.hash || knownHashes.has(t.hash.toLowerCase())) continue;
            if (
              t.from?.toLowerCase() === from.toLowerCase() &&
              t.to?.toLowerCase() === to.toLowerCase() &&
              BigInt(t.value ?? 0) === expectedUnits
            ) {
              return { found: true, txHash: t.hash };
            }
          }
        }
      }
    } else if (input.network === 'TRON' && input.asset === 'USDT') {
      const headers: Record<string, string> = config.TRON_API_KEY ? { 'TRON-PRO-API-KEY': config.TRON_API_KEY } : {};
      const res = await fetch(
        `${config.TRON_API_URL}/v1/accounts/${from}/transactions/trc20?contract_address=${config.TRON_USDT_CONTRACT}&limit=10`,
        { headers, signal: AbortSignal.timeout(4500) },
      );
      if (res.ok) {
        const json = (await res.json()) as { data?: any[] };
        for (const ev of json.data ?? []) {
          const hash = String(ev.transaction_id ?? '');
          if (!hash || knownHashes.has(hash.toLowerCase())) continue;
          if (
            String(ev.from ?? '') === from &&
            String(ev.to ?? '') === to &&
            BigInt(ev.value ?? '0') === expectedUnits
          ) {
            return { found: true, txHash: hash };
          }
        }
      }
    }
  } catch {
    return { found: false };
  }
  return { found: false };
}
