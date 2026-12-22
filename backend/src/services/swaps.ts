import { ethers } from 'ethers';
import { adapter } from '../chains';
import { buildUnsignedTransfer } from '../chains/unsigned';
import { config } from '../config';
import { ASSET_CHAINS, Asset, Chain, assetHuman, assetUnits, isAsset, isChain } from '../lib/assets';
import { one, q } from '../lib/db';
import { badRequest, notFound } from '../lib/errors';
import { getAssetFiatRate, getTreasuryAddresses, getUsdToFiatRates, TOP_25_CURRENCIES } from '../lib/fiat';
import { getMarketTicker } from '../lib/prices';
import { explorerUrl } from './payments';
import { fullPayId } from './users';
import { getLinkedWalletMap } from './wallet';

const TRANSFER_TOPIC = ethers.id('Transfer(address,address,uint256)');

function formatSwapId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `SW${stamp}${rnd}`;
}

export async function getSwapCurrencies() {
  const [ticker, fx] = await Promise.all([getMarketTicker(), getUsdToFiatRates()]);
  return {
    currencies: TOP_25_CURRENCIES.map((c) => ({
      code: c.code,
      name: c.name,
      symbol: c.symbol,
      flag: c.flag,
      perUsd: fx[c.code] ?? c.fallbackPerUsd,
    })),
    assets: ticker.items,
    treasury: getTreasuryAddresses(),
  };
}

export async function prepareSwap(
  userId: string,
  input: { asset: string; network?: string; amount: string; fiatCurrency: string; payoutDetails?: string },
) {
  if (!isAsset(input.asset)) throw badRequest('INVALID_ASSET', 'Unsupported asset');
  const asset = input.asset;
  const amount = assetUnits(asset, input.amount);
  if (amount <= 0n) throw badRequest('INVALID_AMOUNT', 'Amount must be greater than 0');

  const allowedChains = ASSET_CHAINS[asset];
  const chain: Chain = input.network && isChain(input.network) ? input.network : allowedChains[0];
  if (!allowedChains.includes(chain)) {
    throw badRequest('NETWORK_MISMATCH', `${asset} is supported on: ${allowedChains.join(', ')}`);
  }

  const treasury = getTreasuryAddresses();
  const treasuryAddress = treasury[chain];
  if (!treasuryAddress) {
    throw badRequest('TREASURY_NOT_CONFIGURED', `Treasury wallet for ${chain} is not configured yet.`);
  }

  const { rate, currency } = await getAssetFiatRate(asset, input.fiatCurrency);
  const amountHuman = assetHuman(asset, amount);
  const fiatAmount = Math.round(Number(amountHuman) * rate * 100) / 100;

  const senderWallets = await getLinkedWalletMap(userId);
  const sender = senderWallets[chain];

  const walletRequest = await buildUnsignedTransfer({
    chain,
    asset,
    fromAddress: sender?.address ?? treasuryAddress,
    toAddress: treasuryAddress,
    amount,
    note: `CryptoPay Swap ${amountHuman} ${asset} -> ${currency.code}`,
  });

  return {
    quote: {
      asset,
      network: chain,
      amount: amountHuman,
      fiatCurrency: currency.code,
      fiatSymbol: currency.symbol,
      fiatAmount,
      exchangeRate: rate,
      treasuryAddress,
      payoutDetails: input.payoutDetails?.trim() || null,
    },
    senderWallet: sender ? { address: sender.address, walletProvider: sender.walletProvider } : null,
    walletRequest,
  };
}

export async function submitSwap(
  userId: string,
  input: {
    asset: string;
    network: string;
    amount: string;
    fiatCurrency: string;
    payoutDetails?: string;
    txHash?: string;
    fromAddress?: string;
  },
) {
  if (!isAsset(input.asset)) throw badRequest('INVALID_ASSET', 'Unsupported asset');
  if (!isChain(input.network)) throw badRequest('INVALID_NETWORK', 'Invalid network');
  const asset = input.asset;
  const chain = input.network;
  const amount = assetUnits(asset, input.amount);
  if (amount <= 0n) throw badRequest('INVALID_AMOUNT', 'Amount must be greater than 0');

  const treasuryAddress = getTreasuryAddresses()[chain];
  if (!treasuryAddress) throw badRequest('TREASURY_NOT_CONFIGURED', `Treasury wallet for ${chain} is not configured.`);

  const { rate, currency } = await getAssetFiatRate(asset, input.fiatCurrency);
  const amountHuman = assetHuman(asset, amount);
  const fiatAmount = Math.round(Number(amountHuman) * rate * 100) / 100;

  const senderWallets = await getLinkedWalletMap(userId);
  const fromAddress = input.fromAddress?.trim() || senderWallets[chain]?.address || null;

  const row = await one<{ id: string }>(
    `INSERT INTO swaps (
      cpay_swap_id, user_id, asset, chain, crypto_amount, fiat_currency, fiat_amount, exchange_rate,
      payout_details, from_address, treasury_address, tx_hash, status
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PENDING_VERIFY')
    RETURNING id`,
    [
      formatSwapId(),
      userId,
      asset,
      chain,
      amount.toString(),
      currency.code,
      fiatAmount,
      rate,
      input.payoutDetails?.trim().slice(0, 140) || null,
      fromAddress,
      treasuryAddress,
      input.txHash?.trim() || null,
    ],
  );

  // Immediately attempt on-chain treasury verification if a txHash was provided
  if (input.txHash?.trim()) {
    await verifySwapOnChain(row!.id).catch(() => undefined);
  }
  return getSwapById(row!.id);
}

/**
 * Verifies on-chain whether the user's swap transaction actually landed in our Treasury Wallet.
 */
export async function verifySwapOnChain(swapId: string) {
  const s = await one<any>('SELECT * FROM swaps WHERE id = $1', [swapId]);
  if (!s) throw notFound('Swap not found');

  if (!s.tx_hash) {
    await q(
      `UPDATE swaps SET treasury_verified = false, verify_message = $2, updated_at = now() WHERE id = $1`,
      [swapId, 'No transaction hash submitted yet'],
    );
    return getSwapById(swapId);
  }

  const chain = s.chain as Chain;
  const txHash = s.tx_hash as string;
  const treasury = (s.treasury_address as string).toLowerCase();

  let verified = false;
  let failed = false;
  let message = 'Pending blockchain confirmation';

  try {
    if (chain === 'BSC') {
      const bsc = adapter('BSC') as any;
      const [txObj, receipt] = await Promise.all([
        bsc.provider.getTransaction(txHash),
        bsc.provider.getTransactionReceipt(txHash),
      ]);
      if (!receipt) {
        message = 'Transaction not yet mined on BSC';
      } else if (receipt.status !== 1) {
        failed = true;
        message = 'Transaction reverted on-chain (failed)';
      } else if (s.asset === 'BNB') {
        const to = String(txObj?.to ?? '').toLowerCase();
        if (to === treasury) {
          verified = true;
          message = 'Verified on BSC: BNB received by Treasury Wallet';
        } else {
          failed = true;
          message = `Recipient mismatch: sent to ${txObj?.to ?? 'unknown'}, not Treasury`;
        }
      } else {
        // BEP-20 USDT Transfer log check
        const match = (receipt.logs ?? []).some((log: any) => {
          if (log.topics?.[0] !== TRANSFER_TOPIC || log.topics.length < 3) return false;
          const logTo = '0x' + String(log.topics[2]).slice(-40).toLowerCase();
          return logTo === treasury;
        });
        if (match) {
          verified = true;
          message = 'Verified on BSC: USDT (BEP-20) received by Treasury Wallet';
        } else {
          failed = true;
          message = 'Transfer log does not match Treasury Wallet address';
        }
      }
    } else if (chain === 'BTC') {
      const res = await fetch(`${config.BTC_ESPLORA_URL}/tx/${txHash}`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) {
        message = 'Transaction not found on Bitcoin explorer yet';
      } else {
        const data = (await res.json()) as { status?: { confirmed?: boolean }; vout?: { scriptpubkey_address?: string }[] };
        const hasTreasuryOut = (data.vout ?? []).some((v) => String(v.scriptpubkey_address ?? '').toLowerCase() === treasury);
        if (!hasTreasuryOut) {
          failed = true;
          message = 'Bitcoin outputs do not include Treasury Wallet';
        } else if (data.status?.confirmed) {
          verified = true;
          message = 'Verified on Bitcoin: BTC received by Treasury Wallet';
        } else {
          message = 'Seen in Bitcoin mempool (waiting for confirmation)';
        }
      }
    } else {
      // TRON / SOL read-only confirmation check
      const st = await adapter(chain).getTxStatus({ txHash, raw: '' });
      if (st === 'confirmed') {
        verified = true;
        message = `Verified on ${chain}: transaction confirmed on-chain`;
      } else if (st === 'failed' || st === 'dropped') {
        failed = true;
        message = `Transaction ${st} on ${chain}`;
      } else {
        message = `Waiting for confirmation on ${chain}`;
      }
    }
  } catch (err: any) {
    message = `RPC check deferred: ${err?.message ?? 'network timeout'}`;
  }

  const nextStatus =
    s.status === 'COMPLETED'
      ? 'COMPLETED'
      : failed
        ? 'FAILED'
        : verified
          ? 'VERIFIED'
          : 'PENDING_VERIFY';

  await q(
    `UPDATE swaps
        SET treasury_verified = $2,
            verify_message = $3,
            verified_at = CASE WHEN $2 THEN now() ELSE verified_at END,
            status = $4,
            updated_at = now()
      WHERE id = $1`,
    [swapId, verified, message, nextStatus],
  );

  return getSwapById(swapId);
}

function swapView(row: any) {
  const asset = row.asset as Asset;
  const currency = TOP_25_CURRENCIES.find((c) => c.code === row.fiat_currency);
  return {
    id: row.id,
    cpaySwapId: row.cpay_swap_id,
    user: {
      id: row.user_id,
      name: row.user_name ?? 'CryptoPay User',
      payId: row.user_pay_id ? fullPayId(row.user_pay_id) : null,
      phone: row.user_phone ?? null,
    },
    asset,
    network: row.chain as Chain,
    cryptoAmount: assetHuman(asset, row.crypto_amount),
    fiatCurrency: row.fiat_currency,
    fiatSymbol: currency?.symbol ?? row.fiat_currency,
    fiatAmount: Number(row.fiat_amount),
    exchangeRate: Number(row.exchange_rate),
    payoutDetails: row.payout_details,
    fromAddress: row.from_address,
    treasuryAddress: row.treasury_address,
    txHash: row.tx_hash,
    explorerUrl: row.tx_hash && row.chain ? explorerUrl(row.chain, row.tx_hash) : null,
    treasuryVerified: Boolean(row.treasury_verified),
    verifyMessage: row.verify_message,
    verifiedAt: row.verified_at,
    status: row.status as 'PENDING_VERIFY' | 'VERIFIED' | 'COMPLETED' | 'FAILED',
    adminNote: row.admin_note,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

const SWAP_SELECT = `
  SELECT s.*, u.name AS user_name, u.pay_id AS user_pay_id, u.phone AS user_phone
    FROM swaps s
    JOIN users u ON u.id = s.user_id`;

export async function getSwapById(id: string) {
  const row = await one(`${SWAP_SELECT} WHERE s.id = $1`, [id]);
  if (!row) throw notFound('Swap not found');
  return swapView(row);
}

export async function listMySwaps(userId: string) {
  const rows = await q(`${SWAP_SELECT} WHERE s.user_id = $1 ORDER BY s.created_at DESC LIMIT 50`, [userId]);
  return { items: rows.map(swapView) };
}

// ================== ADMIN PANEL SERVICES ==================

export async function getAdminOverview() {
  const [userStats, walletStats, swapStats, txStats] = await Promise.all([
    one<{ total: string }>('SELECT COUNT(*)::text AS total FROM users'),
    one<{ total: string }>('SELECT COUNT(*)::text AS total FROM linked_wallets'),
    one<{
      total: string;
      pending: string;
      verified: string;
      completed: string;
      failed: string;
    }>(`
      SELECT
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE status = 'PENDING_VERIFY')::text AS pending,
        COUNT(*) FILTER (WHERE status = 'VERIFIED')::text AS verified,
        COUNT(*) FILTER (WHERE status = 'COMPLETED')::text AS completed,
        COUNT(*) FILTER (WHERE status = 'FAILED')::text AS failed
      FROM swaps
    `),
    one<{ total: string }>('SELECT COUNT(*)::text AS total FROM transactions'),
  ]);

  const treasury = getTreasuryAddresses();
  const treasuryEntries: Array<{ label: string; chain: Chain; asset: Asset; address: string }> = [
    { label: 'USDT · BNB Smart Chain (BEP-20)', chain: 'BSC', asset: 'USDT', address: treasury.BSC },
    { label: 'BNB · BNB Smart Chain', chain: 'BSC', asset: 'BNB', address: treasury.BSC },
    { label: 'USDT · TRON (TRC-20)', chain: 'TRON', asset: 'USDT', address: treasury.TRON },
    { label: 'Bitcoin (BTC)', chain: 'BTC', asset: 'BTC', address: treasury.BTC },
    ...(treasury.SOL ? [{ label: 'Solana (SOL)', chain: 'SOL' as Chain, asset: 'SOL' as Asset, address: treasury.SOL }] : []),
  ];

  // Fetch live on-chain balance for every Treasury Wallet (fault-tolerant)
  const treasuryWallets = await Promise.all(
    treasuryEntries.map(async (tw) => {
      let balance = '—';
      let balanceOk = false;
      try {
        if (tw.address) {
          const raw = await adapter(tw.chain).getBalance(tw.address, tw.asset);
          balance = assetHuman(tw.asset, raw);
          balanceOk = true;
        }
      } catch {
        balance = '0';
      }
      return { ...tw, balance, balanceOk };
    }),
  );

  return {
    totalUsers: Number(userStats?.total ?? 0),
    totalLinkedWallets: Number(walletStats?.total ?? 0),
    totalTransactions: Number(txStats?.total ?? 0),
    swaps: {
      total: Number(swapStats?.total ?? 0),
      pending: Number(swapStats?.pending ?? 0),
      verified: Number(swapStats?.verified ?? 0),
      completed: Number(swapStats?.completed ?? 0),
      failed: Number(swapStats?.failed ?? 0),
    },
    treasuryWallets,
  };
}

export async function listAllSwapsAdmin(status?: string) {
  const rows = status && status !== 'ALL'
    ? await q(`${SWAP_SELECT} WHERE s.status = $1 ORDER BY s.created_at DESC LIMIT 100`, [status])
    : await q(`${SWAP_SELECT} ORDER BY s.created_at DESC LIMIT 100`);
  return { items: rows.map(swapView) };
}

export async function listAllUsersAdmin(search?: string, page = 1, limit = 50) {
  const term = search?.trim() || '';
  const pattern = `%${term}%`;
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const safePage = Math.max(1, page);
  const offset = (safePage - 1) * safeLimit;

  const [countRow, rows] = await Promise.all([
    one<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM users u
        WHERE ($1 = '' OR u.name ILIKE $2 OR u.pay_id ILIKE $2 OR u.phone ILIKE $2 OR u.country_code ILIKE $2)`,
      [term, pattern],
    ),
    q<{
      id: string;
      name: string | null;
      pay_id: string | null;
      phone: string;
      country_code: string | null;
      currency_code: string | null;
      gender: string | null;
      id_proof_type: string | null;
      has_id_number: boolean;
      has_id_doc: boolean;
      kyc_status: string;
      status: string;
      created_at: string;
      wallet_count: string;
      swap_count: string;
      gold_ug: string;
    }>(
      `SELECT u.id, u.name, u.pay_id, u.phone, u.country_code, u.currency_code, u.gender,
              u.id_proof_type, (u.id_proof_number_enc IS NOT NULL) AS has_id_number,
              (u.id_proof_doc_data IS NOT NULL) AS has_id_doc,
              u.kyc_status, u.status, u.created_at,
              (SELECT COUNT(*) FROM linked_wallets w WHERE w.user_id = u.id)::text AS wallet_count,
              (SELECT COUNT(*) FROM swaps s WHERE s.user_id = u.id)::text AS swap_count,
              COALESCE((SELECT SUM(CASE WHEN entry_type IN ('BUY_CREDIT','REDEEM_DEBIT','CORRECTION') THEN delta_ug ELSE 0 END)
                          FROM gold_ledger gl WHERE gl.user_id = u.id), 0)::text AS gold_ug
         FROM users u
        WHERE ($1 = '' OR u.name ILIKE $2 OR u.pay_id ILIKE $2 OR u.phone ILIKE $2 OR u.country_code ILIKE $2)
        ORDER BY u.created_at DESC
        LIMIT $3 OFFSET $4`,
      [term, pattern, safeLimit, offset],
    ),
  ]);

  const total = Number(countRow?.total ?? 0);
  return {
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    users: rows.map((r) => ({
      id: r.id,
      name: r.name ?? 'Unnamed',
      payId: r.pay_id ? fullPayId(r.pay_id) : null,
      phone: r.phone,
      countryCode: r.country_code ?? 'IN',
      currencyCode: r.currency_code ?? 'INR',
      gender: r.gender,
      idProofType: r.id_proof_type,
      idProofMasked: r.has_id_number ? 'Encrypted ✓' : null,
      hasIdProofDoc: Boolean(r.has_id_doc),
      kycStatus: r.kyc_status,
      status: r.status,
      walletCount: Number(r.wallet_count),
      swapCount: Number(r.swap_count),
      goldHoldingsMg: Math.max(0, Number(r.gold_ug)) / 1000,
      createdAt: r.created_at,
    })),
  };
}

export async function reviewSwapAdmin(
  adminUserId: string,
  swapId: string,
  decision: 'COMPLETED' | 'FAILED',
  adminNote?: string,
) {
  const existing = await one('SELECT id FROM swaps WHERE id = $1', [swapId]);
  if (!existing) throw notFound('Swap not found');
  await q(
    `UPDATE swaps
        SET status = $2,
            admin_note = $3,
            reviewed_by = $4,
            reviewed_at = now(),
            updated_at = now()
      WHERE id = $1`,
    [swapId, decision, adminNote?.trim().slice(0, 200) || null, adminUserId],
  );
  return getSwapById(swapId);
}
