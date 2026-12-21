-- ============================================================================
-- CryptoPe Complete Production Schema for Supabase (PostgreSQL 15/16)
-- Project: https://qyxdaihzjolwaaxtscfh.supabase.co
-- Run this entire script in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Custom ENUM types (idempotent)
DO $$ BEGIN CREATE TYPE kyc_status  AS ENUM ('NONE', 'PENDING', 'VERIFIED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE user_status AS ENUM ('ACTIVE', 'FROZEN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE chain       AS ENUM ('BTC', 'BSC', 'SOL', 'TRON'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE asset       AS ENUM ('BTC', 'BNB', 'SOL', 'USDT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE tx_type     AS ENUM ('DEPOSIT', 'INTERNAL', 'WITHDRAWAL', 'DIRECT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE tx_status   AS ENUM ('PENDING', 'SIGNED', 'BROADCAST', 'COMPLETED', 'FAILED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Users (Sensitive PII fields email_enc & id_proof_number_enc are AES-256-GCM encrypted by backend)
CREATE TABLE IF NOT EXISTS users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone                TEXT NOT NULL UNIQUE,
  pay_id               TEXT UNIQUE,
  name                 TEXT,
  pin_hash             TEXT,
  gender               TEXT DEFAULT 'male',
  avatar_url           TEXT,
  country_code         TEXT NOT NULL DEFAULT 'IN',
  currency_code        TEXT NOT NULL DEFAULT 'INR',
  language             TEXT NOT NULL DEFAULT 'en',
  country_dial_code    TEXT,
  email_enc            TEXT,
  email_hash           TEXT,
  id_proof_type        TEXT,
  id_proof_number_enc  TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  onboarding_step      SMALLINT NOT NULL DEFAULT 1,
  kyc_status           kyc_status NOT NULL DEFAULT 'NONE',
  status               user_status NOT NULL DEFAULT 'ACTIVE',
  hd_index             SERIAL NOT NULL UNIQUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
SELECT setval(pg_get_serial_sequence('users', 'hd_index'), GREATEST(1, COALESCE((SELECT MAX(hd_index) FROM users), 1)), false);

-- 3. Devices & Rotating Sessions
CREATE TABLE IF NOT EXISTS devices (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id      TEXT NOT NULL,
  device_name    TEXT,
  trusted_after  TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked        BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id           UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  refresh_token_hash  TEXT NOT NULL UNIQUE,
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked             BOOLEAN NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Non-Custodial Linked Wallets (Up to 3 wallet slots per user: Wallet 1, Wallet 2, Wallet 3)
CREATE TABLE IF NOT EXISTS linked_wallets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wallet_slot     SMALLINT NOT NULL DEFAULT 1 CHECK (wallet_slot BETWEEN 1 AND 3),
  chain           chain NOT NULL,
  address         TEXT NOT NULL,
  wallet_provider TEXT NOT NULL DEFAULT 'walletconnect',
  label           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT linked_wallets_user_slot_chain_key UNIQUE (user_id, wallet_slot, chain)
);
CREATE INDEX IF NOT EXISTS linked_wallets_address_idx ON linked_wallets (lower(address));
CREATE INDEX IF NOT EXISTS linked_wallets_user_slot_idx ON linked_wallets (user_id, wallet_slot);

-- 5. Direct & On-Chain Transactions
CREATE TABLE IF NOT EXISTS transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type             tx_type NOT NULL,
  status           tx_status NOT NULL,
  asset            asset NOT NULL,
  chain            chain,
  amount           NUMERIC(78,0) NOT NULL CHECK (amount > 0),
  fee              NUMERIC(78,0) NOT NULL DEFAULT 0,
  from_user_id     UUID REFERENCES users(id),
  to_user_id       UUID REFERENCES users(id),
  to_address       TEXT,
  from_address     TEXT,
  tx_hash          TEXT,
  raw_tx           TEXT,
  note             TEXT,
  idempotency_key  TEXT,
  error            TEXT,
  attempts         INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (from_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS transactions_from_idx ON transactions (from_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS transactions_to_idx ON transactions (to_user_id, created_at DESC);

-- 6. Crypto-to-Fiat Treasury Swaps (Top 25 Currencies + On-Chain Treasury Verification + Admin Panel)
CREATE TABLE IF NOT EXISTS swaps (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cpay_swap_id        TEXT NOT NULL UNIQUE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset               asset NOT NULL,
  chain               chain NOT NULL,
  crypto_amount       NUMERIC(78,0) NOT NULL CHECK (crypto_amount > 0),
  fiat_currency       TEXT NOT NULL,
  fiat_amount         NUMERIC(20,2) NOT NULL,
  exchange_rate       NUMERIC(20,6) NOT NULL,
  payout_details      TEXT,
  from_address        TEXT,
  treasury_address    TEXT NOT NULL,
  tx_hash             TEXT,
  treasury_verified   BOOLEAN NOT NULL DEFAULT false,
  verify_message      TEXT,
  verified_at         TIMESTAMPTZ,
  status              TEXT NOT NULL DEFAULT 'PENDING_VERIFY',
  admin_note          TEXT,
  reviewed_by         UUID REFERENCES users(id),
  reviewed_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS swaps_user_idx ON swaps (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS swaps_status_idx ON swaps (status, created_at DESC);

-- 7. Country-Based Bank Accounts, UPI ID & UPI QR (Account/UPI/Routing AES-256-GCM encrypted by backend)
CREATE TABLE IF NOT EXISTS payout_methods (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  country_code    TEXT NOT NULL DEFAULT 'IN',
  currency_code   TEXT NOT NULL DEFAULT 'INR',
  method_type     TEXT NOT NULL DEFAULT 'UPI',
  account_holder  TEXT NOT NULL,
  upi_id          TEXT,
  upi_qr_data     TEXT,
  bank_name       TEXT,
  account_number  TEXT,
  routing_code    TEXT,
  is_default      BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payout_methods_user_idx ON payout_methods (user_id, created_at DESC);

-- 8. Audit Log & Migration Tracker
CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID,
  action      TEXT NOT NULL,
  ip          TEXT,
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  name       TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Mark migrations 001-005 as applied so backend `npm run migrate` stays in sync
INSERT INTO schema_migrations (name) VALUES
  ('001_init.sql'),
  ('002_non_custodial_wallets.sql'),
  ('003_swaps_and_treasury.sql'),
  ('004_profiles_banks_earn.sql'),
  ('005_country_kyc_encryption_lang.sql')
ON CONFLICT (name) DO NOTHING;

-- 9. Security: Enable Row Level Security (RLS) on ALL tables
-- Blocks direct public access via Supabase Anon Key; only the backend Postgres connection can read/write.
ALTER TABLE users             ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE linked_wallets    ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE swaps             ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_methods    ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log         ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
