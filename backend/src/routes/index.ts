import { Readable } from 'node:stream';
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { forbidden, unauthorized } from '../lib/errors';
import { getUsdToFiatRates, isAdminPhone, TOP_25_CURRENCIES } from '../lib/fiat';
import { groqSummarize } from '../lib/groq';
import { getMarketTicker } from '../lib/prices';
import { one, q } from '../lib/db';
import * as appVersion from '../services/appVersion';
import * as auth from '../services/auth';
import * as avatar from '../services/avatar';
import * as earn from '../services/earn';
import * as gold from '../services/gold';
import * as goldAdmin from '../services/goldAdmin';
import * as instantUsdt from '../services/instantUsdt';
import * as news from '../services/news';
import * as payments from '../services/payments';
import * as payouts from '../services/payouts';
import * as swaps from '../services/swaps';
import * as users from '../services/users';
import * as wallet from '../services/wallet';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: auth.AccessClaims;
  }
}

async function requireAuth(req: FastifyRequest) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) throw unauthorized();
  const claims = auth.verifyAccess(h.slice(7));
  if (!(await auth.sessionIsActive(claims.sid))) throw unauthorized('Session ended. Please log in again.');
  req.auth = claims;
}

const uid = (req: FastifyRequest) => req.auth!.sub;

async function requireAdmin(req: FastifyRequest) {
  const u = await one<{ phone: string }>('SELECT phone FROM users WHERE id = $1', [uid(req)]);
  if (!u || !isAdminPhone(u.phone)) {
    throw forbidden('ADMIN_ONLY', 'Admin access is restricted.');
  }
}

export async function registerRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({ ok: true, mode: 'non-custodial' }));
  app.get('/v1/app/version', async () => appVersion.getLatestAppVersion());

  // Public version info (strictly hides any repo, source, or upstream URL)
  app.get('/v1/app/public-info', async () => {
    const info = await appVersion.getLatestAppVersion();
    return {
      appName: 'CryptoPe',
      version: info.latestVersion,
      platform: 'Android 7.0+ (APK)',
      publishedAt: info.publishedAt,
    };
  });

  // Stealth APK Download Proxy: streams APK bytes directly so upstream release host is 100% hidden
  app.get('/download/cryptope.apk', async (_req, reply) => {
    const info = await appVersion.getLatestAppVersion();
    if (!info.downloadUrl || !info.downloadUrl.toLowerCase().endsWith('.apk')) {
      return reply.code(404).send({ error: 'APK_UNAVAILABLE', message: 'APK package is currently updating.' });
    }
    const upstream = await fetch(info.downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'CryptoPe-Downloader' },
    });
    if (!upstream.ok || !upstream.body) {
      return reply.code(502).send({ error: 'DOWNLOAD_FAILED', message: 'Unable to fetch APK right now. Please try again.' });
    }
    const len = upstream.headers.get('content-length');
    reply.header('Content-Type', 'application/vnd.android.package-archive');
    reply.header('Content-Disposition', `attachment; filename="CryptoPe-v${info.latestVersion}.apk"`);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'public, max-age=300');
    if (len) reply.header('Content-Length', len);
    return reply.send(Readable.fromWeb(upstream.body as any));
  });
  app.get('/v1/users/:id/avatar', async (req, reply) => {
    const params = z.object({ id: z.string().uuid() }).parse(req.params);
    const img = await avatar.getUserAvatarBinary(params.id);
    reply.header('Content-Type', img.mime);
    reply.header('Cache-Control', 'public, max-age=3600');
    return reply.send(img.buffer);
  });

  // ------------ Auth (public) ------------
  app.post(
    '/v1/auth/otp/request',
    { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } },
    async (req) => {
      const body = z.object({ phone: z.string().min(10).max(20) }).parse(req.body);
      return auth.requestOtp(body.phone, req.ip);
    },
  );

  app.post(
    '/v1/auth/otp/verify',
    { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } },
    async (req) => {
      const body = z
        .object({ phone: z.string(), code: z.string(), deviceId: z.string(), deviceName: z.string().max(80).optional() })
        .parse(req.body);
      const res = await auth.verifyOtpAndLogin(body.phone, body.code, body.deviceId, body.deviceName);
      await audit(null, 'login', req.ip, { phone: body.phone.slice(-4), deviceName: body.deviceName });
      return res;
    },
  );

  app.post(
    '/v1/auth/refresh',
    { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } },
    async (req) => {
      const body = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
      return auth.refreshSession(body.refreshToken);
    },
  );

  // ------------ Authenticated ------------
  app.register(async (r) => {
    r.addHook('preHandler', requireAuth);

    r.post('/v1/auth/logout', async (req) => {
      await auth.logout(req.auth!.sid);
      return { ok: true };
    });

    // Profile & setup
    r.get('/v1/me', async (req) => users.getProfile(uid(req)));

    r.patch('/v1/me', async (req) => {
      const body = z
        .object({
          name: z.string().optional(),
          gender: z.enum(['male', 'female', 'other']).optional(),
          avatarUrl: z.string().max(500).nullable().optional(),
          countryCode: z.string().min(2).max(4).optional(),
          currencyCode: z.string().min(3).max(5).optional(),
          language: z.string().min(2).max(8).optional(),
          email: z.string().max(120).optional(),
          idProofType: z.string().max(40).optional(),
          idProofNumber: z.string().max(60).optional(),
        })
        .parse(req.body);
      await users.updateProfile(uid(req), body);
      return users.getProfile(uid(req));
    });

    r.get('/v1/payid/available', async (req) => {
      const query = z.object({ id: z.string() }).parse(req.query);
      return { available: await users.payIdAvailable(query.id, uid(req)) };
    });

    // Conversational Onboarding: UPI live check + atomic permanent reservation + draft/complete
    r.get('/upi/check', async (req) => {
      const query = z.object({ id: z.string() }).parse(req.query);
      return users.checkUpiIdWithSuggestions(query.id, uid(req));
    });

    r.post('/upi/reserve', async (req) => {
      const body = z.object({ id: z.string() }).parse(req.body);
      const res = await users.reserveUpiId(uid(req), body.id);
      await audit(uid(req), 'upi.reserve', req.ip, { payId: res.payId });
      return res;
    });

    r.get('/v1/onboarding/email-check', async (req) => {
      const query = z.object({ email: z.string() }).parse(req.query);
      return users.checkEmailAvailable(uid(req), query.email);
    });

    const onboardingSchema = z.object({
      fullName: z.string().optional(),
      countryDialCode: z.string().max(8).optional(),
      countryOfResidence: z.string().min(2).max(4).optional(),
      currency: z.string().min(3).max(5).optional(),
      govIdType: z.string().max(40).optional(),
      govIdNumber: z.string().max(60).optional(),
      email: z.string().max(120).optional(),
      gender: z.enum(['male', 'female']).optional(),
      onboardingStep: z.coerce.number().int().min(1).max(10).optional(),
    });

    r.patch('/v1/onboarding/draft', async (req) => {
      const body = onboardingSchema.parse(req.body);
      return users.saveOnboardingDraft(uid(req), body);
    });

    r.post('/v1/onboarding/complete', async (req) => {
      const body = onboardingSchema.parse(req.body);
      const profile = await users.saveOnboardingDraft(uid(req), { ...body, complete: true });
      await audit(uid(req), 'onboarding.complete', req.ip, { country: profile.countryCode });
      return profile;
    });

    r.post('/v1/me/payid', async (req) => {
      const body = z.object({ payId: z.string() }).parse(req.body);
      const payId = await users.claimPayId(uid(req), body.payId);
      await audit(uid(req), 'payid.claim', req.ip, { payId });
      return { payId };
    });

    r.post('/v1/me/pin', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (req) => {
      const body = z.object({ pin: z.string(), currentPin: z.string().optional(), reset: z.boolean().optional() }).parse(req.body);
      await auth.setPin(uid(req), body.pin, body.currentPin, Boolean(body.reset));
      await audit(uid(req), 'pin.set', req.ip);
      return { ok: true };
    });

    r.post('/v1/me/id-proof-doc', { bodyLimit: 8 * 1024 * 1024 }, async (req) => {
      const b = z.object({ imageBase64: z.string().min(32) }).parse(req.body);
      const res = await avatar.saveUserIdProofDoc(uid(req), b.imageBase64);
      await audit(uid(req), 'profile.id_proof_doc.upload', req.ip, { mime: res.mime, bytes: res.bytes });
      return res;
    });

    r.post('/v1/me/pin/verify', { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } }, async (req) => {
      const body = z.object({ pin: z.string() }).parse(req.body);
      await auth.verifyPin(uid(req), body.pin);
      return { ok: true };
    });

    // Linked Non-Custodial Wallets (PhonePe-style: Pay ID -> user's own wallet)
    r.get('/v1/wallets', async (req) => ({ wallets: await wallet.listLinkedWallets(uid(req)) }));

    r.post('/v1/wallets/link', async (req) => {
      const body = z
        .object({
          walletSlot: z.coerce.number().int().min(1).max(4).optional(),
          wallets: z
            .array(
              z.object({
                chain: z.string(),
                address: z.string().min(10).max(120),
                walletProvider: z.string().max(40).optional(),
                label: z.string().max(60).optional(),
                walletSlot: z.coerce.number().int().min(1).max(4).optional(),
              }),
            )
            .min(1)
            .max(10),
        })
        .parse(req.body);
      const linked = await wallet.linkWallets(uid(req), body.wallets, body.walletSlot);
      await audit(uid(req), 'wallets.link', req.ip, {
        slot: body.walletSlot ?? body.wallets[0]?.walletSlot ?? 1,
        chains: body.wallets.map((w) => w.chain),
      });
      return { wallets: linked };
    });

    r.delete('/v1/wallets/slot/:slot', async (req) => {
      const params = z.object({ slot: z.coerce.number().int().min(1).max(3) }).parse(req.params);
      const linked = await wallet.unlinkWalletSlot(uid(req), params.slot);
      await audit(uid(req), 'wallets.unlink_slot', req.ip, { slot: params.slot });
      return { wallets: linked };
    });

    r.delete('/v1/wallets/:chain', async (req) => {
      const params = z.object({ chain: z.string() }).parse(req.params);
      const query = z.object({ slot: z.coerce.number().int().min(1).max(3).optional() }).parse(req.query);
      const linked = await wallet.unlinkWallet(uid(req), params.chain, query.slot);
      await audit(uid(req), 'wallets.unlink', req.ip, { chain: params.chain, slot: query.slot });
      return { wallets: linked };
    });

    // Live On-Chain Balances & Receive Info
    r.get('/v1/assets', async () => wallet.getAssetConfig());
    r.get('/v1/wallet/balances', async (req) => wallet.getBalances(uid(req)));
    r.get('/v1/wallet/receive', async (req) => wallet.getReceiveInfo(uid(req)));

    // Resolve recipient Pay ID / phone / address -> linked on-chain wallet addresses
    r.post('/v1/resolve', async (req) => {
      const body = z.object({ to: z.string().min(3).max(120) }).parse(req.body);
      const res = await payments.resolveRecipient(body.to, uid(req));
      return res.kind === 'user'
        ? { kind: 'user', payId: res.payId, name: res.name, networks: res.linkedChains, addresses: res.addresses }
        : { kind: 'external', address: res.address, networks: res.chains };
    });

    const payBody = z.object({
      to: z.string().min(3).max(120),
      asset: z.string(),
      network: z.string().optional(),
      amount: z.string().max(40),
      note: z.string().max(100).optional(),
      walletSlot: z.coerce.number().int().min(1).max(4).optional(),
    });

    r.post('/v1/pay/quote', async (req) => {
      const b = payBody.parse(req.body);
      return payments.quote(uid(req), {
        to: b.to,
        asset: b.asset,
        chain: b.network,
        amount: b.amount,
        note: b.note,
        walletSlot: b.walletSlot as 1 | 2 | 3 | 4 | undefined,
      });
    });

    // Build unsigned tx payload for WalletConnect / wallet popup approval
    r.post('/v1/pay/prepare', async (req) => {
      const b = payBody.parse(req.body);
      return payments.preparePayment(uid(req), {
        to: b.to,
        asset: b.asset,
        chain: b.network,
        amount: b.amount,
        note: b.note,
        walletSlot: b.walletSlot as 1 | 2 | 3 | 4 | undefined,
      });
    });

    // Record txHash after user approves in their connected wallet
    r.post('/v1/pay/record', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply: FastifyReply) => {
      const b = z
        .object({
          to: z.string().min(3).max(120),
          asset: z.string(),
          network: z.string(),
          amount: z.string().max(40),
          note: z.string().max(100).optional(),
          txHash: z.string().max(140).optional(),
          fromAddress: z.string().max(120).optional(),
          toAddress: z.string().max(120).optional(),
          walletSlot: z.coerce.number().int().min(1).max(4).optional(),
          idempotencyKey: z.string().max(80).optional(),
        })
        .parse(req.body);
      const res = await payments.recordDirectPayment(uid(req), {
        ...b,
        walletSlot: b.walletSlot as 1 | 2 | 3 | 4 | undefined,
      });
      await audit(uid(req), 'pay.direct', req.ip, { txId: res.id, asset: res.asset, network: res.network, txHash: res.txHash });
      reply.code(201);
      return res;
    });

    // Live Crypto Market Ticker in User's Local Currency (CoinGecko API)
    r.get('/v1/market/ticker', async (req) => {
      const [ticker, u, fx] = await Promise.all([
        getMarketTicker(),
        one<{ country_code: string; currency_code: string }>('SELECT country_code, currency_code FROM users WHERE id = $1', [uid(req)]),
        getUsdToFiatRates(),
      ]);
      const currencyCode = u?.currency_code ?? 'INR';
      const cur = TOP_25_CURRENCIES.find((c) => c.code === currencyCode) ?? TOP_25_CURRENCIES[0];
      const fxRate = fx[cur.code] ?? cur.fallbackPerUsd;
      return {
        updatedAt: ticker.updatedAt,
        currencyCode: cur.code,
        currencySymbol: cur.symbol,
        items: ticker.items.map((item) => ({
          ...item,
          localPrice: cur.code === 'INR' ? item.inr : Math.round(item.usd * fxRate * 100) / 100,
          currencySymbol: cur.symbol,
          currencyCode: cur.code,
        })),
      };
    });

    // Top 10 Fresh Crypto News + AI Pulse (Refreshes every 24 hours)
    r.get('/v1/ai/news', async () => news.getTop10CryptoNews());

    // Top 25 Yielding Platforms (refreshed every 3 hours)
    r.get('/v1/earn', async () => earn.getTop25YieldPlatforms());

    // Groq AI Market & Activity Summary
    r.get('/v1/ai/summary', async () => {
      const ticker = await getMarketTicker();
      const topLine = ticker.items.map((t) => `${t.asset}: ₹${Math.round(t.inr)} (${t.change24h >= 0 ? '+' : ''}${t.change24h}%)`).join(', ');
      const fallback = `Live market snapshot: ${topLine}. Self-custody wallets are active with 0% platform fee.`;
      return groqSummarize(`Give a 1-sentence crisp crypto market update for an Indian crypto payments user based on: ${topLine}`, fallback);
    });

    // Profile photo upload (verified magic bytes, max 5 MB, EXIF/GPS stripped)
    r.post('/v1/me/avatar', { bodyLimit: 8 * 1024 * 1024 }, async (req) => {
      const body = z.object({ imageBase64: z.string().min(20) }).parse(req.body);
      const res = await avatar.saveUserAvatar(uid(req), body.imageBase64);
      await audit(uid(req), 'avatar.upload', req.ip, { mime: res.mime, bytes: res.bytes });
      return users.getProfile(uid(req));
    });

    r.delete('/v1/me/avatar', async (req) => {
      await avatar.removeUserAvatar(uid(req));
      await audit(uid(req), 'avatar.remove', req.ip);
      return users.getProfile(uid(req));
    });

    // Country-Based Bank Accounts, UPI ID & UPI QR (Single source of truth for Profile + Swap)
    r.get('/v1/payout-methods', async (req) => ({ items: await payouts.listPayoutMethods(uid(req)) }));

    r.post('/v1/payout-methods', async (req, reply: FastifyReply) => {
      const b = z
        .object({
          countryCode: z.string().min(2).max(4),
          currencyCode: z.string().min(3).max(5),
          methodType: z.string().min(2).max(12),
          accountHolder: z.string().min(2).max(80),
          upiId: z.string().max(80).optional(),
          upiQrData: z.string().max(300).optional(),
          bankName: z.string().max(80).optional(),
          accountNumber: z.string().max(60).optional(),
          routingCode: z.string().max(60).optional(),
          isDefault: z.boolean().optional(),
          pin: z.string().optional(),
        })
        .parse(req.body);
      // Require existing PIN when user has one set before changing/adding UPI or Bank details
      const uPin = await one<{ has_pin: boolean }>('SELECT (pin_hash IS NOT NULL) AS has_pin FROM users WHERE id = $1', [uid(req)]);
      if (uPin?.has_pin) {
        if (!b.pin) throw forbidden('PIN_REQUIRED', 'Enter your 6-digit PIN to save UPI or bank details.');
        await auth.verifyPin(uid(req), b.pin);
      }
      const item = await payouts.addPayoutMethod(uid(req), b);
      await audit(uid(req), 'payout.add', req.ip, { methodType: b.methodType });
      reply.code(201);
      return item;
    });

    r.delete('/v1/payout-methods/:id', async (req) => {
      const params = z.object({ id: z.string().uuid() }).parse(req.params);
      await payouts.deletePayoutMethod(uid(req), params.id);
      return { ok: true };
    });

    // User Directory & Search
    r.get('/v1/users', async (req) => {
      const query = z.object({ q: z.string().max(60).optional() }).parse(req.query);
      return { users: await users.listUsersDirectory(uid(req), query.q) };
    });

    // Permanent Contact Nicknames, Wallet Tags (Trust/Binance/MetaMask) & Hidden Contacts
    r.get('/v1/contacts/prefs', async (req) => {
      const rows = await q<{ contact_key: string; nickname: string | null; wallet_tag: string | null; hidden: boolean }>(
        'SELECT contact_key, nickname, wallet_tag, hidden FROM user_contact_prefs WHERE user_id = $1',
        [uid(req)],
      );
      const prefs: Record<string, { nickname?: string; walletTag?: string; hidden?: boolean }> = {};
      for (const row of rows) {
        prefs[row.contact_key] = {
          ...(row.nickname ? { nickname: row.nickname } : {}),
          ...(row.wallet_tag ? { walletTag: row.wallet_tag } : {}),
          ...(row.hidden ? { hidden: true } : {}),
        };
      }
      return { prefs };
    });

    r.patch('/v1/contacts/prefs', async (req) => {
      const b = z
        .object({
          contactKey: z.string().min(2).max(160),
          nickname: z.string().max(80).nullable().optional(),
          walletTag: z.string().max(40).nullable().optional(),
          hidden: z.boolean().optional(),
        })
        .parse(req.body);
      const existing = await one<{ nickname: string | null; wallet_tag: string | null; hidden: boolean }>(
        'SELECT nickname, wallet_tag, hidden FROM user_contact_prefs WHERE user_id = $1 AND contact_key = $2',
        [uid(req), b.contactKey],
      );
      const nextNick = b.nickname !== undefined ? (b.nickname?.trim() || null) : (existing?.nickname ?? null);
      const nextTag = b.walletTag !== undefined ? (b.walletTag?.trim() || null) : (existing?.wallet_tag ?? null);
      const nextHidden = b.hidden !== undefined ? b.hidden : (existing?.hidden ?? false);
      await q(
        `INSERT INTO user_contact_prefs (user_id, contact_key, nickname, wallet_tag, hidden, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (user_id, contact_key)
         DO UPDATE SET nickname = EXCLUDED.nickname, wallet_tag = EXCLUDED.wallet_tag, hidden = EXCLUDED.hidden, updated_at = now()`,
        [uid(req), b.contactKey, nextNick, nextTag, nextHidden],
      );
      return { ok: true, contactKey: b.contactKey, nickname: nextNick, walletTag: nextTag, hidden: nextHidden };
    });

    // Crypto -> Top 25 Fiat Treasury Swaps
    r.get('/v1/swaps/currencies', async () => swaps.getSwapCurrencies());

    r.post('/v1/swaps/prepare', async (req) => {
      const b = z
        .object({
          asset: z.string(),
          network: z.string().optional(),
          amount: z.string().max(40),
          fiatCurrency: z.string().min(3).max(5),
          payoutDetails: z.string().max(140).optional(),
        })
        .parse(req.body);
      return swaps.prepareSwap(uid(req), b);
    });

    r.post('/v1/swaps/submit', async (req, reply: FastifyReply) => {
      const b = z
        .object({
          asset: z.string(),
          network: z.string(),
          amount: z.string().max(40),
          fiatCurrency: z.string().min(3).max(5),
          payoutDetails: z.string().max(140).optional(),
          txHash: z.string().max(140).optional(),
          fromAddress: z.string().max(120).optional(),
        })
        .parse(req.body);
      const res = await swaps.submitSwap(uid(req), b);
      await audit(uid(req), 'swap.submit', req.ip, { swapId: res.id, asset: res.asset, fiat: res.fiatCurrency, txHash: res.txHash });
      reply.code(201);
      return res;
    });

    r.get('/v1/swaps', async (req) => swaps.listMySwaps(uid(req)));

    // ============ Investment > Gold (User Side, behind Admin On/Off switch) ============
    r.get('/v1/gold/overview', async (req) => {
      const query = z.object({ country: z.string().max(4).optional() }).parse(req.query);
      return gold.getLiveGoldOverview(uid(req), query.country);
    });

    r.post('/v1/gold/terms/accept', async (req) => gold.acceptGoldTerms(uid(req)));

    r.post('/v1/gold/quote', async (req) => {
      const b = z
        .object({
          countryCode: z.string().max(4).optional(),
          coin: z.enum(['BNB', 'USDT']),
          network: z.enum(['BSC', 'TRON']),
          localAmount: z.coerce.number().positive().optional(),
          milligrams: z.coerce.number().positive().optional(),
          xautUnits: z.coerce.number().positive().optional(),
        })
        .parse(req.body);
      return gold.createGoldQuote(uid(req), b);
    });

    r.post('/v1/gold/deposits', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply: FastifyReply) => {
      const b = z
        .object({
          quoteId: z.string().uuid(),
          txHash: z.string().min(16).max(160),
          sendingAddress: z.string().min(16).max(120),
          payoutAddress: z.string().min(16).max(120),
          payoutUpi: z.string().max(120).optional(),
          screenshotBase64: z.string().optional(),
          idempotencyKey: z.string().max(80).optional(),
        })
        .parse(req.body);
      const res = await gold.submitGoldDeposit(uid(req), b);
      reply.code(201);
      return res;
    });

    r.post('/v1/gold/deposits/:id/accept-recalc', async (req) => {
      const params = z.object({ id: z.string().uuid() }).parse(req.params);
      const body = z.object({ accept: z.boolean() }).parse(req.body);
      return gold.acceptRecalculatedDeposit(uid(req), params.id, body.accept);
    });

    r.get('/v1/gold/wallet', async (req) => gold.getGoldWallet(uid(req)));

    r.post('/v1/gold/redeem', async (req, reply: FastifyReply) => {
      const b = z
        .object({
          lotId: z.string().uuid(),
          milligrams: z.coerce.number().positive().optional(),
          xautUnits: z.coerce.number().positive().optional(),
          payoutAddress: z.string().min(16).max(120).optional(),
          payoutUpi: z.string().max(120).optional(),
          pin: z.string().optional(),
          idempotencyKey: z.string().max(80).optional(),
        })
        .parse(req.body);
      const res = await gold.requestGoldRedemption(uid(req), b);
      reply.code(201);
      return res;
    });

    r.post('/v1/gold/payout-address', async (req) => {
      const b = z.object({ newAddress: z.string().min(20).max(120), pin: z.string().optional() }).parse(req.body);
      return gold.requestPayoutAddressChange(uid(req), b.newAddress, b.pin);
    });

    // ============ Admin Panel (Strictly restricted to ADMIN_PHONES: 7502774016) ============
    r.register(async (admin) => {
      admin.addHook('preHandler', requireAdmin);

      admin.get('/v1/admin/overview', async () => swaps.getAdminOverview());

      admin.get('/v1/admin/users', async (req) => {
        const query = z
          .object({
            q: z.string().max(60).optional(),
            page: z.coerce.number().int().min(1).optional(),
            limit: z.coerce.number().int().min(1).max(200).optional(),
          })
          .parse(req.query);
        return swaps.listAllUsersAdmin(query.q, query.page, query.limit);
      });

      admin.get('/v1/admin/users/:id/id-proof-doc', async (req, reply: FastifyReply) => {
        const params = z.object({ id: z.string().uuid() }).parse(req.params);
        const doc = await avatar.getUserIdProofDocBinary(params.id);
        reply.header('Content-Type', doc.mime);
        reply.header('Cache-Control', 'private, max-age=300');
        return reply.send(doc.buffer);
      });

      admin.get('/v1/admin/swaps', async (req) => {
        const query = z.object({ status: z.string().optional() }).parse(req.query);
        return swaps.listAllSwapsAdmin(query.status);
      });

      admin.post('/v1/admin/swaps/:id/verify', async (req) => {
        const params = z.object({ id: z.string().uuid() }).parse(req.params);
        return swaps.verifySwapOnChain(params.id);
      });

      admin.post('/v1/admin/swaps/:id/review', async (req) => {
        const params = z.object({ id: z.string().uuid() }).parse(req.params);
        const body = z
          .object({
            decision: z.enum(['COMPLETED', 'FAILED']),
            adminNote: z.string().max(200).optional(),
          })
          .parse(req.body);
        const res = await swaps.reviewSwapAdmin(uid(req), params.id, body.decision, body.adminNote);
        await audit(uid(req), 'admin.swap.review', req.ip, { swapId: params.id, decision: body.decision });
        return res;
      });

      // ---- Admin Panel > Gold ----
      admin.get('/v1/admin/gold/dashboard', async () => goldAdmin.getGoldAdminDashboard());

      admin.get('/v1/admin/gold/deposits', async (req) => {
        const query = z.object({ status: z.string().optional() }).parse(req.query);
        return goldAdmin.listGoldDepositsAdmin(query.status);
      });

      admin.post('/v1/admin/gold/deposits/:id/verify', async (req) => {
        const params = z.object({ id: z.string().uuid() }).parse(req.params);
        return goldAdmin.verifyGoldDepositOnChain(uid(req), params.id, req.ip);
      });

      admin.post('/v1/admin/gold/deposits/:id/review', async (req) => {
        const params = z.object({ id: z.string().uuid() }).parse(req.params);
        const body = z
          .object({ decision: z.enum(['APPROVED', 'REJECTED']), reason: z.string().max(240).optional() })
          .parse(req.body);
        return goldAdmin.reviewGoldDepositAdmin(uid(req), params.id, body.decision, body.reason, req.ip);
      });

      admin.get('/v1/admin/gold/redemptions', async (req) => {
        const query = z.object({ status: z.string().optional() }).parse(req.query);
        return goldAdmin.listGoldRedemptionsAdmin(query.status);
      });

      admin.post('/v1/admin/gold/redemptions/:id/review', async (req) => {
        const params = z.object({ id: z.string().uuid() }).parse(req.params);
        const body = z
          .object({
            decision: z.enum(['APPROVED', 'PAID', 'REJECTED']),
            reason: z.string().max(240).optional(),
            payoutTxHash: z.string().max(160).optional(),
          })
          .parse(req.body);
        return goldAdmin.reviewGoldRedemptionAdmin(uid(req), params.id, body.decision, body, req.ip);
      });

      admin.patch('/v1/admin/gold/settings', async (req) => {
        const body = z
          .object({
            enabled: z.boolean().optional(),
            buyingPaused: z.boolean().optional(),
            physicalGoldHeldGrams: z.coerce.number().min(0).optional(),
            defaultBuyMarginBps: z.coerce.number().int().min(0).max(2000).optional(),
            defaultSellMarginBps: z.coerce.number().int().min(0).max(2000).optional(),
            defaultTaxBps: z.coerce.number().int().min(0).max(3000).optional(),
            redeemFeeBps: z.coerce.number().int().min(0).max(1000).optional(),
            minBuyInr: z.coerce.number().min(10).optional(),
            maxBuyInr: z.coerce.number().min(100).optional(),
            quoteTtlSeconds: z.coerce.number().int().min(60).max(3600).optional(),
          })
          .parse(req.body);
        return goldAdmin.updateGoldSettingsAdmin(uid(req), body, req.ip);
      });

      admin.get('/v1/admin/gold/export.csv', async (_req, reply) => {
        const csv = await goldAdmin.exportGoldLedgerCsv();
        reply.header('Content-Type', 'text/csv; charset=utf-8');
        reply.header('Content-Disposition', 'attachment; filename="cryptope-gold-ledger.csv"');
        return reply.send(csv);
      });
    });

    // Instant 1-Tap BEP-20 USDT (One-time approve on connect -> zero popup transfers)
    r.get('/v1/pay/instant-usdt/status', async (req) => {
      const query = z.object({ walletSlot: z.coerce.number().int().min(1).max(4).optional() }).parse(req.query);
      return instantUsdt.getInstantUsdtStatus(uid(req), query.walletSlot as any);
    });

    r.post('/v1/pay/instant-usdt/approve-prepare', async (req) => {
      const body = z
        .object({
          capUsdt: z.coerce.number().min(0).max(100000),
          walletSlot: z.coerce.number().int().min(1).max(4).optional(),
        })
        .parse(req.body);
      return instantUsdt.prepareUsdtApproval(uid(req), body.capUsdt, body.walletSlot as any);
    });

    r.post(
      '/v1/pay/instant-usdt/send',
      { config: { rateLimit: { max: 20, timeWindow: '5 minutes' } } },
      async (req, reply: FastifyReply) => {
      const body = z
        .object({
          to: z.string().min(3).max(120),
          amount: z.string(),
          note: z.string().max(100).optional(),
          pin: z.string().optional(),
          walletSlot: z.coerce.number().int().min(1).max(4).optional(),
          idempotencyKey: z.string().max(80).optional(),
        })
        .parse(req.body);
      const txRes = await instantUsdt.executeInstantUsdtTransfer(uid(req), body as any);
      await audit(uid(req), 'pay.instant_usdt', req.ip, {
        txId: txRes.id,
        amount: txRes.amount,
        txHash: txRes.txHash,
      });
      reply.code(201);
      return txRes;
    });

    r.post('/v1/pay/detect-onchain', async (req) => {
      const body = z
        .object({
          asset: z.string(),
          network: z.string(),
          fromAddress: z.string().min(10).max(120),
          toAddress: z.string().min(10).max(120),
          amount: z.string(),
        })
        .parse(req.body);
      return payments.detectRecentOnChainPayment(uid(req), body);
    });

    // History
    r.get('/v1/transactions', async (req) => {
      const query = z.object({ before: z.string().datetime().optional(), limit: z.coerce.number().optional() }).parse(req.query);
      return payments.listTransactions(uid(req), query.before, query.limit);
    });

    r.get('/v1/transactions/with/:peerId', async (req) => {
      const params = z.object({ peerId: z.string().uuid() }).parse(req.params);
      return payments.listTransactionsWithUser(uid(req), params.peerId);
    });

    r.get('/v1/transactions/:id', async (req) => {
      const params = z.object({ id: z.string().uuid() }).parse(req.params);
      return payments.getTransaction(uid(req), params.id);
    });
  });
}
