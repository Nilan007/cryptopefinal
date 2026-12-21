import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 chars'),
  ENCRYPTION_KEY: z.string().min(32).optional(),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),

  PAY_ID_DOMAIN: z.string().default('cpay'),
  NETWORK: z.enum(['mainnet']).default('mainnet'),

  // Development helpers - NEVER enable in production
  DEV_EXPOSE_OTP: bool,
  DEV_FIXED_OTP: z.string().optional(),

  // SMS (MSG91 / Twilio etc.) - see src/lib/sms.ts
  SMS_PROVIDER: z.enum(['console', 'msg91', 'twilio']).default('console'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  TWILIO_VERIFY_SERVICE_SID: z.string().optional(),

  // Security policy
  NEW_DEVICE_COOLDOWN_HOURS: z.coerce.number().default(24),
  REQUIRE_KYC_FOR_WITHDRAWAL: bool,

  // Optional legacy custodial mnemonic (not required in non-custodial wallet-linked mode)
  MASTER_MNEMONIC: z.string().optional(),

  // ---- BSC ----
  BSC_RPC_URL: z.string().url(),
  BSC_CHAIN_ID: z.coerce.number(),
  BSC_USDT_CONTRACT: z.string().min(1),
  BSC_USDT_DECIMALS: z.coerce.number().default(18),
  BSC_CONFIRMATIONS: z.coerce.number().default(15),
  BSC_START_BLOCK: z.coerce.number().optional(),

  // ---- TRON ----
  TRON_API_URL: z.string().url(),
  TRON_API_KEY: z.string().optional(),
  TRON_USDT_CONTRACT: z.string().min(1),
  TRON_FEE_LIMIT_SUN: z.coerce.number().default(30_000_000), // 30 TRX max burn
  TRON_GAS_TOPUP_SUN: z.coerce.number().default(30_000_000), // TRX sent to deposit address before USDT sweep
  TRON_START_BLOCK: z.coerce.number().optional(),

  // ---- SOLANA ----
  SOL_RPC_URL: z.string().url(),

  // ---- BITCOIN ----
  BTC_ESPLORA_URL: z.string().url(),
  BTC_CONFIRMATIONS: z.coerce.number().default(2),

  // Withdrawal fees charged to the user (human units)
  FEE_BTC: z.string().default('0.00005'),
  FEE_BNB: z.string().default('0.0005'),
  FEE_SOL: z.string().default('0.0001'),
  FEE_USDT_TRON: z.string().default('1.5'),
  FEE_USDT_BSC: z.string().default('0.3'),

  // Minimum withdrawal (human units)
  MIN_WITHDRAW_BTC: z.string().default('0.0001'),
  MIN_WITHDRAW_BNB: z.string().default('0.001'),
  MIN_WITHDRAW_SOL: z.string().default('0.01'),
  MIN_WITHDRAW_USDT: z.string().default('2'),

  // Daily external withdrawal limit per asset (human units)
  DAILY_LIMIT_BTC: z.string().default('0.05'),
  DAILY_LIMIT_BNB: z.string().default('5'),
  DAILY_LIMIT_SOL: z.string().default('50'),
  DAILY_LIMIT_USDT: z.string().default('2000'),

  // Sweep thresholds (human units)
  SWEEP_MIN_BTC: z.string().default('0.0002'),
  SWEEP_MIN_BNB: z.string().default('0.005'),
  SWEEP_MIN_SOL: z.string().default('0.02'),
  SWEEP_MIN_USDT: z.string().default('5'),

  PRICE_API_URL: z.string().default('https://api.coingecko.com/api/v3/simple/price'),
  COINGECKO_API_KEY: z.string().default(''),
  GROQ_API_KEY: z.string().default(''),

  // ---- Admin Access (comma-separated phone numbers) ----
  ADMIN_PHONES: z.string().default('+917502774016'),

  // ---- Treasury Wallets for Crypto -> Fiat Swaps ----
  TREASURY_BSC_ADDRESS: z.string().default('0x677d689122b4f25e275b2e8c0ea390c1aee1447c'),
  // Optional dedicated BSC Relayer Gas Wallet private key for 1-Tap Instant BEP-20 USDT transfers
  BSC_RELAYER_PRIVATE_KEY: z.string().default(''),
  TREASURY_TRON_ADDRESS: z.string().default('TUo8zjEBd58XzucYgRFeaSPaDG4oxBti1A'),
  TREASURY_BTC_ADDRESS: z.string().default('1KvWp3sHYh3PNEd9vvhCrAL2A2rPZ73x5j'),
  TREASURY_SOL_ADDRESS: z.string().default(''),

  // ---- GitHub In-App Auto-Update Config ----
  GITHUB_REPO: z.string().default('Nilan007/cryptopefinal'),
  APP_LATEST_VERSION: z.string().default('1.0.0'),
  APP_MIN_VERSION: z.string().default('1.0.0'),
  APP_APK_URL: z.string().default(''),
  APP_RELEASE_NOTES: z.string().default('Latest improvements, security upgrades, and bug fixes.'),

  // ---- Licensed Gold Price API (Server-side only; buying pauses if missing/stale) ----
  GOLD_API_KEY: z.string().default(''),
  GOLD_API_URL: z.string().default('https://www.goldapi.io/api/XAU/USD'),
  BSCSCAN_API_KEY: z.string().default(''),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:\n', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;

if (config.NODE_ENV === 'production') {
  if (config.DEV_EXPOSE_OTP || config.DEV_FIXED_OTP) {
    throw new Error('DEV_EXPOSE_OTP / DEV_FIXED_OTP must not be set in production');
  }
  if (config.SMS_PROVIDER === 'console') {
    throw new Error('SMS_PROVIDER=console is not allowed in production');
  }
}
