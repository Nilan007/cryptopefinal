import { config } from '../config';
import { one, q, tx } from '../lib/db';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { getUsdToFiatRates, TOP_25_CURRENCIES } from '../lib/fiat';
import { getMarketTicker } from '../lib/prices';
import { validateAndSanitizeBase64Image } from './avatar';
import { verifyPin } from './auth';

export const TROY_OZ_GRAMS = 31.1034768;
export const UG_PER_MG = 1_000;
export const UG_PER_GRAM = 1_000_000;

export type GoldCoin = 'BNB' | 'USDT';
export type GoldNetwork = 'BSC' | 'TRON';

export interface GoldSettingsRow {
  id: number;
  enabled: boolean;
  buying_paused: boolean;
  physical_gold_held_ug: string;
  quote_ttl_seconds: number;
  price_max_age_seconds: number;
  price_source: string;
  default_buy_margin_bps: number;
  default_sell_margin_bps: number;
  default_tax_bps: number;
  redeem_fee_bps: number;
  min_buy_inr: string;
  max_buy_inr: string;
  kyc_required_above_inr: string;
  receiving_addresses: Record<string, string>;
  pending_address_change: Record<string, unknown> | null;
  country_rules: Record<string, { enabled?: boolean; buyMarginBps?: number; sellMarginBps?: number; taxBps?: number; minInr?: number }>;
  coin_rules: Record<string, { enabled?: boolean; minInr?: number; confirmations?: number }>;
  updated_at: string;
}

export async function getGoldSettings(): Promise<GoldSettingsRow> {
  const row = await one<GoldSettingsRow>('SELECT * FROM gold_settings WHERE id = 1');
  if (!row) throw new Error('gold_settings row missing; run migration 008');
  return row;
}

function formatGoldId(prefix: 'GLD' | 'RDM'): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${stamp}${rnd}`;
}

/**
 * Fetches live 24K XAU/USD price from licensed server-side API (GoldAPI.io / Metals.dev).
 * NEVER returns a fake price. If feed fails or key is missing, returns latest DB price
 * with `stale: true` and pauses buying automatically when older than `price_max_age_seconds`.
 */
export async function fetchAndStoreLiveGoldPrice(): Promise<{
  xauUsdPerOz: number | null;
  usdPerGram24k: number | null;
  fetchedAt: string | null;
  source: string;
  stale: boolean;
}> {
  const settings = await getGoldSettings();
  const maxAgeMs = Math.max(60, settings.price_max_age_seconds) * 1000;

  const latest = await one<{ source: string; xau_usd_per_oz: string; usd_per_gram_24k: string; fetched_at: string }>(
    'SELECT source, xau_usd_per_oz, usd_per_gram_24k, fetched_at FROM gold_prices ORDER BY fetched_at DESC LIMIT 1',
  );

  // Use recent cached DB row if < 60s old
  if (latest && Date.now() - new Date(latest.fetched_at).getTime() < 60_000) {
    return {
      xauUsdPerOz: Number(latest.xau_usd_per_oz),
      usdPerGram24k: Number(latest.usd_per_gram_24k),
      fetchedAt: latest.fetched_at,
      source: latest.source,
      stale: false,
    };
  }

  // Try live licensed API if server key is configured
  if (config.GOLD_API_KEY) {
    try {
      const res = await fetch(config.GOLD_API_URL, {
        headers: {
          'x-access-token': config.GOLD_API_KEY,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as { price?: number; metals?: { gold?: number } };
        const xauPerOz = Number(data.price ?? data.metals?.gold ?? 0);
        if (xauPerOz > 500) {
          const usdPerG = xauPerOz / TROY_OZ_GRAMS;
          const inserted = await one<{ fetched_at: string }>(
            'INSERT INTO gold_prices (source, xau_usd_per_oz, usd_per_gram_24k) VALUES ($1, $2, $3) RETURNING fetched_at',
            [settings.price_source, xauPerOz.toFixed(6), usdPerG.toFixed(6)],
          );
          return {
            xauUsdPerOz: xauPerOz,
            usdPerGram24k: usdPerG,
            fetchedAt: inserted!.fetched_at,
            source: settings.price_source,
            stale: false,
          };
        }
      }
    } catch {
      /* fall through to staleness check */
    }
  }

  if (latest) {
    const ageMs = Date.now() - new Date(latest.fetched_at).getTime();
    return {
      xauUsdPerOz: Number(latest.xau_usd_per_oz),
      usdPerGram24k: Number(latest.usd_per_gram_24k),
      fetchedAt: latest.fetched_at,
      source: latest.source,
      stale: ageMs > maxAgeMs,
    };
  }

  return {
    xauUsdPerOz: null,
    usdPerGram24k: null,
    fetchedAt: null,
    source: settings.price_source,
    stale: true,
  };
}

function resolveCountryCurrency(countryCode: string) {
  const map: Record<string, string> = {
    IN: 'INR',
    AE: 'AED',
    US: 'USD',
    GB: 'GBP',
    SG: 'SGD',
    DE: 'EUR',
    FR: 'EUR',
    AU: 'AUD',
    CA: 'CAD',
    SA: 'SAR',
    QA: 'QAR',
    JP: 'JPY',
    MY: 'MYR',
    TH: 'THB',
    PH: 'PHP',
    ID: 'IDR',
    KR: 'KRW',
    BR: 'BRL',
    ZA: 'ZAR',
    CH: 'CHF',
  };
  const code = map[countryCode.toUpperCase()] ?? 'USD';
  return TOP_25_CURRENCIES.find((c) => c.code === code) ?? TOP_25_CURRENCIES[0];
}

export async function getLiveGoldOverview(userId: string, countryOverride?: string) {
  const [settings, user, price, fx, historyRows] = await Promise.all([
    getGoldSettings(),
    one<{ country_code: string; currency_code: string; gold_terms_accepted_at: string | null; kyc_status: string }>(
      'SELECT country_code, currency_code, gold_terms_accepted_at, kyc_status FROM users WHERE id = $1',
      [userId],
    ),
    fetchAndStoreLiveGoldPrice(),
    getUsdToFiatRates(),
    q<{ usd_per_gram_24k: string; fetched_at: string }>(
      'SELECT usd_per_gram_24k, fetched_at FROM gold_prices ORDER BY fetched_at DESC LIMIT 24',
    ),
  ]);

  const countryCode = (countryOverride || user?.country_code || 'IN').toUpperCase();
  const currency = resolveCountryCurrency(countryCode);
  const fxRate = fx[currency.code] ?? currency.fallbackPerUsd;
  const inrRate = fx.INR ?? 86.8;

  const cRule = settings.country_rules?.[countryCode] ?? {};
  const buyMarginBps = cRule.buyMarginBps ?? settings.default_buy_margin_bps;
  const sellMarginBps = cRule.sellMarginBps ?? settings.default_sell_margin_bps;
  const taxBps = cRule.taxBps ?? settings.default_tax_bps;
  const countryEnabled = cRule.enabled !== false;

  const minInr = Math.max(10, Number(cRule.minInr ?? settings.min_buy_inr ?? 10));
  const minLocal = Math.round(((minInr / inrRate) * fxRate) * 100) / 100;
  const maxInr = Number(settings.max_buy_inr ?? 500000);
  const maxLocal = Math.round(((maxInr / inrRate) * fxRate) * 100) / 100;

  let buyPricePerGramLocal: number | null = null;
  let buyPricePerMgLocal: number | null = null;
  let sellPricePerGramLocal: number | null = null;
  let sellPricePerMgLocal: number | null = null;

  if (price.usdPerGram24k !== null) {
    const baseLocalPerG = price.usdPerGram24k * fxRate;
    buyPricePerGramLocal = Math.round(baseLocalPerG * (1 + buyMarginBps / 10_000) * 100) / 100;
    buyPricePerMgLocal = Math.round((buyPricePerGramLocal / 1000) * 10000) / 10000;
    sellPricePerGramLocal = Math.round(baseLocalPerG * (1 - sellMarginBps / 10_000) * 100) / 100;
    sellPricePerMgLocal = Math.round((sellPricePerGramLocal / 1000) * 10000) / 10000;
  }

  const buyingAvailable =
    settings.enabled &&
    !settings.buying_paused &&
    countryEnabled &&
    !price.stale &&
    buyPricePerGramLocal !== null;

  const pauseReason = !settings.enabled
    ? 'Gold investment is currently disabled by administrator.'
    : settings.buying_paused
      ? 'Gold buying is temporarily paused by administrator.'
      : !countryEnabled
        ? `Gold buying is currently not enabled in ${countryCode}.`
        : price.stale || buyPricePerGramLocal === null
          ? 'Live gold price feed is stale or unavailable. Buying is automatically paused for your safety.'
          : null;

  const quickInrPresets = [10, 50, 100, 500];
  const quickAmounts = quickInrPresets.map((inrAmt) =>
    currency.code === 'INR' ? inrAmt : Math.max(0.1, Math.round(((inrAmt / inrRate) * fxRate) * 100) / 100),
  );

  const chart = historyRows
    .reverse()
    .map((r) => ({
      time: r.fetched_at,
      pricePerGram: Math.round(Number(r.usd_per_gram_24k) * fxRate * 100) / 100,
    }));

  return {
    enabled: settings.enabled,
    buyingAvailable,
    pauseReason,
    countryCode,
    currencyCode: currency.code,
    currencySymbol: currency.symbol,
    fxRate,
    stale: price.stale,
    lastUpdatedAt: price.fetchedAt,
    priceSource: price.source,
    xauUsdPerOz: price.xauUsdPerOz,
    buyPricePerGramLocal,
    buyPricePerMgLocal,
    sellPricePerGramLocal,
    sellPricePerMgLocal,
    buyMarginPct: buyMarginBps / 100,
    sellMarginPct: sellMarginBps / 100,
    taxPct: taxBps / 100,
    redeemFeePct: settings.redeem_fee_bps / 100,
    minLocal,
    maxLocal,
    quickAmounts,
    quoteTtlSeconds: settings.quote_ttl_seconds,
    termsAccepted: Boolean(user?.gold_terms_accepted_at),
    receivingAddresses: settings.receiving_addresses,
    coins: [
      { coin: 'USDT' as const, network: 'BSC' as const, label: 'USDT (BEP20)', enabled: settings.coin_rules?.USDT_BSC?.enabled !== false },
      { coin: 'USDT' as const, network: 'TRON' as const, label: 'USDT (TRC20)', enabled: settings.coin_rules?.USDT_TRON?.enabled !== false },
      { coin: 'BNB' as const, network: 'BSC' as const, label: 'BNB (BEP20)', enabled: settings.coin_rules?.BNB_BSC?.enabled !== false },
    ],
    chart,
  };
}

export async function acceptGoldTerms(userId: string) {
  await q('UPDATE users SET gold_terms_accepted_at = now() WHERE id = $1', [userId]);
  return { ok: true, acceptedAt: new Date().toISOString() };
}

export async function createGoldQuote(
  userId: string,
  input: {
    countryCode?: string;
    coin: GoldCoin;
    network: GoldNetwork;
    localAmount?: number;
    milligrams?: number;
  },
) {
  const overview = await getLiveGoldOverview(userId, input.countryCode);
  if (!overview.buyingAvailable || !overview.buyPricePerGramLocal || !overview.xauUsdPerOz) {
    throw badRequest('GOLD_BUY_PAUSED', overview.pauseReason ?? 'Gold buying is currently unavailable');
  }
  if (!overview.termsAccepted) {
    throw badRequest('TERMS_REQUIRED', 'Please accept the Gold Risk, Fees & Terms disclosure first.');
  }
  if (input.coin === 'BNB' && input.network !== 'BSC') {
    throw badRequest('INVALID_NETWORK', 'BNB is only supported on BSC (BEP20)');
  }

  const settings = await getGoldSettings();
  const receivingAddress = settings.receiving_addresses?.[input.network];
  if (!receivingAddress) {
    throw badRequest('NO_RECEIVING_ADDRESS', `Admin receiving address for ${input.network} is not configured.`);
  }

  const taxMultiplier = 1 + overview.taxPct / 100;
  let localAmount = Number(input.localAmount ?? 0);
  if ((!localAmount || localAmount <= 0) && input.milligrams && input.milligrams > 0) {
    localAmount = Math.round((input.milligrams / 1000) * overview.buyPricePerGramLocal * taxMultiplier * 100) / 100;
  }
  if (!Number.isFinite(localAmount) || localAmount < overview.minLocal) {
    throw badRequest('BELOW_MINIMUM', `Minimum purchase is ${overview.currencySymbol}${overview.minLocal.toFixed(2)} (equivalent of ₹10).`);
  }
  if (localAmount > overview.maxLocal) {
    throw badRequest('ABOVE_MAXIMUM', `Maximum purchase is ${overview.currencySymbol}${overview.maxLocal.toFixed(2)}.`);
  }

  // KYC check above admin threshold
  const userRow = await one<{ kyc_status: string }>('SELECT kyc_status FROM users WHERE id = $1', [userId]);
  const fx = await getUsdToFiatRates();
  const inrEquivalent = (localAmount / overview.fxRate) * (fx.INR ?? 86.8);
  if (inrEquivalent > Number(settings.kyc_required_above_inr) && userRow?.kyc_status !== 'VERIFIED') {
    throw forbidden('KYC_REQUIRED', `KYC verification is required for purchases above ₹${settings.kyc_required_above_inr}.`);
  }

  // Pre-tax gold value -> integer micrograms (ALWAYS rounded DOWN)
  const preTaxLocal = localAmount / taxMultiplier;
  const taxLocal = Math.round((localAmount - preTaxLocal) * 100) / 100;
  const goldUg = Math.floor((preTaxLocal / overview.buyPricePerGramLocal) * UG_PER_GRAM);
  if (goldUg <= 0) throw badRequest('AMOUNT_TOO_SMALL', 'Amount too small to purchase gold.');

  const ticker = await getMarketTicker();
  const coinUsd = ticker.items.find((t) => t.asset === input.coin)?.usd ?? (input.coin === 'USDT' ? 1 : 600);
  const usdAmount = localAmount / overview.fxRate;
  const coinAmount = Math.ceil((usdAmount / coinUsd) * 1e8) / 1e8;

  // Estimated network gas fee in USD
  const estNetworkFeeUsd = input.network === 'BSC' ? 0.08 : 1.25;
  const highFeeWarning = usdAmount > 0 && estNetworkFeeUsd / usdAmount > 0.15;

  const expiresAt = new Date(Date.now() + overview.quoteTtlSeconds * 1000);
  const cRule = settings.country_rules?.[overview.countryCode] ?? {};
  const marginBps = cRule.buyMarginBps ?? settings.default_buy_margin_bps;
  const taxBps = cRule.taxBps ?? settings.default_tax_bps;

  const row = await one<{ id: string; expires_at: string }>(
    `INSERT INTO gold_quotes (
      user_id, country_code, currency_code, coin, network, local_amount, usd_amount,
      coin_usd_price, coin_amount, est_network_fee_usd, xau_usd_per_oz, fx_rate,
      price_per_gram_local, margin_bps, tax_bps, gold_ug, receiving_address, expires_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
    RETURNING id, expires_at`,
    [
      userId,
      overview.countryCode,
      overview.currencyCode,
      input.coin,
      input.network,
      localAmount.toFixed(2),
      usdAmount.toFixed(6),
      coinUsd.toFixed(6),
      coinAmount.toFixed(8),
      estNetworkFeeUsd.toFixed(6),
      overview.xauUsdPerOz.toFixed(6),
      overview.fxRate.toFixed(6),
      overview.buyPricePerGramLocal.toFixed(4),
      marginBps,
      taxBps,
      goldUg,
      receivingAddress,
      expiresAt,
    ],
  );

  return {
    quoteId: row!.id,
    countryCode: overview.countryCode,
    currencyCode: overview.currencyCode,
    currencySymbol: overview.currencySymbol,
    coin: input.coin,
    network: input.network,
    localAmount,
    taxLocal,
    taxPct: overview.taxPct,
    marginPct: overview.buyMarginPct,
    pricePerGramLocal: overview.buyPricePerGramLocal,
    goldUg,
    goldMg: goldUg / UG_PER_MG,
    goldGrams: goldUg / UG_PER_GRAM,
    coinAmount: coinAmount.toFixed(input.coin === 'USDT' ? 4 : 6),
    estNetworkFeeUsd,
    highFeeWarning,
    receivingAddress,
    expiresAt: row!.expires_at,
    ttlSeconds: overview.quoteTtlSeconds,
  };
}

export async function submitGoldDeposit(
  userId: string,
  input: {
    quoteId: string;
    txHash: string;
    sendingAddress: string;
    payoutAddress: string;
    screenshotBase64?: string;
    idempotencyKey?: string;
  },
) {
  const hashClean = input.txHash.trim();
  if (hashClean.length < 16) throw badRequest('INVALID_TX_HASH', 'Enter a valid blockchain transaction hash.');

  if (input.idempotencyKey) {
    const existing = await one('SELECT * FROM gold_deposits WHERE user_id = $1 AND idempotency_key = $2', [
      userId,
      input.idempotencyKey,
    ]);
    if (existing) return existing;
  }

  const quote = await one<any>('SELECT * FROM gold_quotes WHERE id = $1 AND user_id = $2', [input.quoteId, userId]);
  if (!quote) throw notFound('Quote not found');
  if (quote.status === 'USED') throw conflict('QUOTE_USED', 'This quote has already been submitted.');

  let screenshotBuf: Buffer | null = null;
  let screenshotMime: string | null = null;
  if (input.screenshotBase64?.trim()) {
    const img = validateAndSanitizeBase64Image(input.screenshotBase64);
    screenshotBuf = img.buffer;
    screenshotMime = img.mime;
  }

  const isExpired = new Date(quote.expires_at).getTime() < Date.now();
  const initialStatus = isExpired ? 'EXPIRED' : 'SUBMITTED';

  try {
    const deposit = await tx(async (c) => {
      const dupHash = await c.query('SELECT id FROM gold_deposits WHERE lower(tx_hash) = lower($1)', [hashClean]);
      if (dupHash.rows.length > 0) {
        throw conflict('DUPLICATE_TX_HASH', 'This transaction hash has already been submitted.');
      }
      await c.query('UPDATE gold_quotes SET status = $2 WHERE id = $1', [quote.id, isExpired ? 'EXPIRED' : 'USED']);
      const inserted = await c.query(
        `INSERT INTO gold_deposits (
          cpay_gold_id, quote_id, user_id, country_code, currency_code, coin, network,
          expected_coin_amount, local_amount, quoted_price_per_g, quoted_gold_ug,
          sending_address, receiving_address, payout_address, tx_hash,
          screenshot_data, screenshot_mime, status, idempotency_key
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        RETURNING *`,
        [
          formatGoldId('GLD'),
          quote.id,
          userId,
          quote.country_code,
          quote.currency_code,
          quote.coin,
          quote.network,
          quote.coin_amount,
          quote.local_amount,
          quote.price_per_gram_local,
          quote.gold_ug,
          input.sendingAddress.trim(),
          quote.receiving_address,
          input.payoutAddress.trim(),
          hashClean,
          screenshotBuf,
          screenshotMime,
          initialStatus,
          input.idempotencyKey || null,
        ],
      );
      return inserted.rows[0];
    });
    return {
      id: deposit.id,
      cpayGoldId: deposit.cpay_gold_id,
      status: deposit.status,
      goldMg: Number(deposit.quoted_gold_ug) / UG_PER_MG,
      message: isExpired
        ? 'Quote expired before submission — routed to admin review for recalculation or refund.'
        : 'Deposit submitted! Gold will be credited after admin verifies your transaction on-chain.',
    };
  } catch (err: any) {
    if (err.code === '23505') throw conflict('DUPLICATE_TX_HASH', 'This transaction hash has already been submitted.');
    throw err;
  }
}

export async function acceptRecalculatedDeposit(userId: string, depositId: string, accept: boolean) {
  const dep = await one<any>('SELECT * FROM gold_deposits WHERE id = $1 AND user_id = $2', [depositId, userId]);
  if (!dep) throw notFound('Deposit not found');
  if (!['EXPIRED', 'AMOUNT_MISMATCH'].includes(dep.status)) {
    throw badRequest('INVALID_STATE', 'This deposit does not require recalculation confirmation.');
  }
  await q('UPDATE gold_deposits SET user_accepted_recalc = $2, updated_at = now() WHERE id = $1', [depositId, accept]);
  return { ok: true, accepted: accept };
}

/**
 * Gold Wallet summary — strictly computed from append-only `gold_ledger` + active `gold_lots`.
 */
export async function getGoldWallet(userId: string) {
  const [overview, ledgerSum, pendingRow, lots, deposits, redemptions] = await Promise.all([
    getLiveGoldOverview(userId),
    one<{ total_ug: string; locked_ug: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN entry_type IN ('BUY_CREDIT','REDEEM_DEBIT','CORRECTION') THEN delta_ug ELSE 0 END), 0)::text AS total_ug,
         COALESCE(SUM(CASE WHEN entry_type IN ('REDEEM_LOCK','REDEEM_UNLOCK','REDEEM_DEBIT') THEN -delta_ug ELSE 0 END), 0)::text AS locked_ug
       FROM gold_ledger WHERE user_id = $1`,
      [userId],
    ),
    one<{ pending_ug: string }>(
      `SELECT COALESCE(SUM(quoted_gold_ug), 0)::text AS pending_ug
         FROM gold_deposits WHERE user_id = $1 AND status IN ('SUBMITTED','VERIFYING','EXPIRED','AMOUNT_MISMATCH')`,
      [userId],
    ),
    q<any>('SELECT * FROM gold_lots WHERE user_id = $1 AND remaining_gold_ug > 0 ORDER BY created_at ASC', [userId]),
    q<any>(
      `SELECT id, cpay_gold_id, coin, network, expected_coin_amount, received_coin_amount, local_amount, currency_code,
              quoted_gold_ug, recalculated_gold_ug, user_accepted_recalc, tx_hash, status, reject_reason, created_at
         FROM gold_deposits WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [userId],
    ),
    q<any>(
      `SELECT id, cpay_redeem_id, lot_id, coin, network, gold_ug, sell_price_per_g, currency_code,
              gross_local, fee_bps, net_local, payable_coin_amount, payout_address, payout_tx_hash, status, reject_reason, created_at
         FROM gold_redemptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [userId],
    ),
  ]);

  const totalUg = Math.max(0, Number(ledgerSum?.total_ug ?? 0));
  const lockedUg = lots.reduce((acc, l) => acc + Number(l.locked_gold_ug ?? 0), 0);
  const availableUg = Math.max(0, totalUg - lockedUg);
  const pendingUg = Number(pendingRow?.pending_ug ?? 0);

  const investedLocal = lots.reduce((acc, l) => {
    const ratio = Number(l.remaining_gold_ug) / Math.max(1, Number(l.original_gold_ug));
    return acc + Number(l.invested_local) * ratio;
  }, 0);

  const sellPerG = overview.sellPricePerGramLocal ?? 0;
  const currentValueLocal = Math.round(((totalUg / UG_PER_GRAM) * sellPerG) * 100) / 100;
  const pnlLocal = Math.round((currentValueLocal - investedLocal) * 100) / 100;

  return {
    currencyCode: overview.currencyCode,
    currencySymbol: overview.currencySymbol,
    sellPricePerGramLocal: overview.sellPricePerGramLocal,
    totalUg,
    totalMg: totalUg / UG_PER_MG,
    totalGrams: totalUg / UG_PER_GRAM,
    availableUg,
    availableMg: availableUg / UG_PER_MG,
    lockedUg,
    lockedMg: lockedUg / UG_PER_MG,
    pendingUg,
    pendingMg: pendingUg / UG_PER_MG,
    investedLocal: Math.round(investedLocal * 100) / 100,
    currentValueLocal,
    pnlLocal,
    lots: lots.map((l) => ({
      id: l.id,
      coin: l.coin,
      network: l.network,
      payoutAddress: l.payout_address,
      originalMg: Number(l.original_gold_ug) / UG_PER_MG,
      remainingMg: Number(l.remaining_gold_ug) / UG_PER_MG,
      lockedMg: Number(l.locked_gold_ug) / UG_PER_MG,
      availableMg: Math.max(0, Number(l.remaining_gold_ug) - Number(l.locked_gold_ug)) / UG_PER_MG,
      createdAt: l.created_at,
    })),
    deposits,
    redemptions,
  };
}

/**
 * Lot-based Gold Redemption with row-level lock (`FOR UPDATE`), immediate ledger lock, and PIN confirmation.
 * Concurrent redeem requests can NEVER exceed the lot's available balance.
 */
export async function requestGoldRedemption(
  userId: string,
  input: {
    lotId: string;
    milligrams: number;
    pin?: string;
    idempotencyKey?: string;
  },
) {
  const goldUg = Math.floor(Number(input.milligrams) * UG_PER_MG);
  if (!Number.isFinite(goldUg) || goldUg <= 0) {
    throw badRequest('INVALID_GOLD_AMOUNT', 'Enter a valid gold amount in milligrams.');
  }

  // Confirm with PIN when user has a PIN set
  const uRow = await one<{ has_pin: boolean }>('SELECT (pin_hash IS NOT NULL) AS has_pin FROM users WHERE id = $1', [userId]);
  if (uRow?.has_pin) {
    if (!input.pin) throw forbidden('PIN_REQUIRED', 'Enter your 6-digit PIN to confirm redemption.');
    await verifyPin(userId, input.pin);
  }

  if (input.idempotencyKey) {
    const existing = await one('SELECT * FROM gold_redemptions WHERE user_id = $1 AND idempotency_key = $2', [
      userId,
      input.idempotencyKey,
    ]);
    if (existing) return existing;
  }

  const overview = await getLiveGoldOverview(userId);
  if (overview.stale || !overview.sellPricePerGramLocal) {
    throw badRequest('PRICE_STALE', 'Live gold sell price is currently unavailable. Please try again shortly.');
  }

  const settings = await getGoldSettings();
  const ticker = await getMarketTicker();

  return tx(async (c) => {
    // Row lock prevents race condition across simultaneous redeem requests
    const lotRes = await c.query<any>(
      'SELECT * FROM gold_lots WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [input.lotId, userId],
    );
    const lot = lotRes.rows[0];
    if (!lot) throw notFound('Gold lot not found');

    const availableUg = Number(lot.remaining_gold_ug) - Number(lot.locked_gold_ug);
    if (goldUg > availableUg) {
      throw badRequest('INSUFFICIENT_GOLD', `Only ${(availableUg / UG_PER_MG).toFixed(3)} mg available in this lot.`);
    }

    const grossLocal = Math.round(((goldUg / UG_PER_GRAM) * overview.sellPricePerGramLocal!) * 100) / 100;
    const feeLocal = Math.round(grossLocal * (settings.redeem_fee_bps / 10_000) * 100) / 100;
    const netLocal = Math.max(0, Math.round((grossLocal - feeLocal) * 100) / 100);

    const coinUsd = ticker.items.find((t) => t.asset === lot.coin)?.usd ?? (lot.coin === 'USDT' ? 1 : 600);
    const payableUsd = netLocal / overview.fxRate;
    const payableCoin = Math.floor((payableUsd / coinUsd) * 1e8) / 1e8;
    if (payableCoin <= 0) throw badRequest('AMOUNT_TOO_SMALL', 'Redemption value too small after fees.');

    const rdmRes = await c.query<any>(
      `INSERT INTO gold_redemptions (
        cpay_redeem_id, user_id, lot_id, coin, network, gold_ug, sell_price_per_g,
        currency_code, gross_local, fee_bps, net_local, payable_coin_amount,
        payout_address, status, idempotency_key
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'REQUESTED',$14)
      RETURNING *`,
      [
        formatGoldId('RDM'),
        userId,
        lot.id,
        lot.coin,
        lot.network,
        goldUg,
        overview.sellPricePerGramLocal!.toFixed(4),
        overview.currencyCode,
        grossLocal.toFixed(2),
        settings.redeem_fee_bps,
        netLocal.toFixed(2),
        payableCoin.toFixed(8),
        lot.payout_address,
        input.idempotencyKey || null,
      ],
    );
    const rdm = rdmRes.rows[0];

    // Lock gold immediately in lot + append-only ledger
    await c.query('UPDATE gold_lots SET locked_gold_ug = locked_gold_ug + $2 WHERE id = $1', [lot.id, goldUg]);
    await c.query(
      `INSERT INTO gold_ledger (user_id, entry_type, delta_ug, ref_type, ref_id, note, created_by)
       VALUES ($1, 'REDEEM_LOCK', $2, 'gold_redemption', $3, 'Locked for redemption request', $1)`,
      [userId, -goldUg, rdm.id],
    );

    return {
      id: rdm.id,
      cpayRedeemId: rdm.cpay_redeem_id,
      status: rdm.status,
      goldMg: goldUg / UG_PER_MG,
      netLocal,
      payableCoin: payableCoin.toFixed(lot.coin === 'USDT' ? 4 : 6),
      coin: lot.coin,
      network: lot.network,
      payoutAddress: lot.payout_address,
    };
  });
}

/**
 * Payout address change requires PIN/OTP + 24-hour security hold + admin review.
 */
export async function requestPayoutAddressChange(userId: string, newAddress: string, pin?: string) {
  const clean = newAddress.trim();
  if (clean.length < 20) throw badRequest('INVALID_ADDRESS', 'Enter a valid wallet address');
  const uRow = await one<{ has_pin: boolean }>('SELECT (pin_hash IS NOT NULL) AS has_pin FROM users WHERE id = $1', [userId]);
  if (uRow?.has_pin) {
    if (!pin) throw forbidden('PIN_REQUIRED', 'Enter your 6-digit PIN to request a payout address change.');
    await verifyPin(userId, pin);
  }
  const holdUntil = new Date(Date.now() + 24 * 3600_000);
  await q(
    'UPDATE users SET gold_payout_address_pending = $2, gold_payout_hold_until = $3 WHERE id = $1',
    [userId, clean, holdUntil],
  );
  return { ok: true, pendingAddress: clean, holdUntil: holdUntil.toISOString() };
}
