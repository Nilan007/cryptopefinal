-- CryptoPay initial schema
-- Amounts are stored as NUMERIC(78,0) in the asset's INTERNAL base unit:
--   BTC  -> satoshi (8 decimals)
--   BNB  -> wei (18 decimals)
--   SOL  -> lamport (9 decimals)
--   USDT -> micro-USDT (6 decimals)  (BEP-20 USDT's 18 decimals are normalised to 6)

CREATE TYPE kyc_status AS ENUM ('NONE', 'PENDING', 'VERIFIED', 'REJECTED');
CREATE TYPE user_status AS ENUM ('ACTIVE', 'FROZEN');
CREATE TYPE chain AS ENUM ('BTC', 'BSC', 'SOL', 'TRON');
CREATE TYPE asset AS ENUM ('BTC', 'BNB', 'SOL', 'USDT');
CREATE TYPE tx_type AS ENUM ('DEPOSIT', 'INTERNAL', 'WITHDRAWAL');
CREATE TYPE tx_status AS ENUM ('PENDING', 'SIGNED', 'BROADCAST', 'COMPLETED', 'FAILED');

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone         TEXT NOT NULL UNIQUE,
  pay_id        TEXT UNIQUE,
  name          TEXT,
  pin_hash      TEXT,
  kyc_status    kyc_status NOT NULL DEFAULT 'NONE',
  status        user_status NOT NULL DEFAULT 'ACTIVE',
  hd_index      SERIAL NOT NULL UNIQUE,           -- HD derivation index for deposit addresses (0 is reserved for the hot wallet)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- hd_index 0 is the hot wallet; users start at 1
SELECT setval(pg_get_serial_sequence('users', 'hd_index'), 1, false);

CREATE TABLE devices (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id      TEXT NOT NULL,
  device_name    TEXT,
  trusted_after  TIMESTAMPTZ NOT NULL DEFAULT now(), -- external withdrawals blocked until this time (new-device cooling)
  revoked        BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

CREATE TABLE sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id           UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  refresh_token_hash  TEXT NOT NULL UNIQUE,
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked             BOOLEAN NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE deposit_addresses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chain         chain NOT NULL,
  address       TEXT NOT NULL UNIQUE,
  hd_index      INTEGER NOT NULL,
  needs_sweep   BOOLEAN NOT NULL DEFAULT false,
  cursor        TEXT,                               -- per-address scan cursor (SOL signature / BTC txid)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, chain)
);
CREATE INDEX deposit_addresses_sweep_idx ON deposit_addresses (chain) WHERE needs_sweep;

-- Current balance per user per asset (source of truth for spendability; ledger_entries is the audit trail)
CREATE TABLE balances (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset       asset NOT NULL,
  available   NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (available >= 0),
  locked      NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (locked >= 0),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, asset)
);

-- Every user-visible money movement
CREATE TABLE transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type             tx_type NOT NULL,
  status           tx_status NOT NULL,
  asset            asset NOT NULL,
  chain            chain,                           -- null for INTERNAL
  amount           NUMERIC(78,0) NOT NULL CHECK (amount > 0),
  fee              NUMERIC(78,0) NOT NULL DEFAULT 0,
  from_user_id     UUID REFERENCES users(id),
  to_user_id       UUID REFERENCES users(id),
  to_address       TEXT,
  from_address     TEXT,
  tx_hash          TEXT,
  raw_tx           TEXT,                            -- signed tx stored BEFORE broadcast (crash-safe re-broadcast)
  note             TEXT,
  idempotency_key  TEXT,
  error            TEXT,
  attempts         INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (from_user_id, idempotency_key)
);
CREATE INDEX transactions_from_idx ON transactions (from_user_id, created_at DESC);
CREATE INDEX transactions_to_idx ON transactions (to_user_id, created_at DESC);
CREATE INDEX transactions_pending_idx ON transactions (status) WHERE type = 'WITHDRAWAL' AND status IN ('PENDING','SIGNED','BROADCAST');

-- Double-entry journal. For every journal_id, SUM(amount) per asset = 0.
-- account: 'user:<uuid>:available' | 'user:<uuid>:locked' | 'system:external' | 'system:fees'
CREATE TABLE ledger_entries (
  id              BIGSERIAL PRIMARY KEY,
  journal_id      UUID NOT NULL,
  transaction_id  UUID REFERENCES transactions(id),
  account         TEXT NOT NULL,
  asset           asset NOT NULL,
  amount          NUMERIC(78,0) NOT NULL,           -- signed
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_account_idx ON ledger_entries (account, asset);
CREATE INDEX ledger_entries_journal_idx ON ledger_entries (journal_id);

-- On-chain deposits we have seen (dedupe key)
CREATE TABLE deposits (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain           chain NOT NULL,
  tx_hash         TEXT NOT NULL,
  output_index    INTEGER NOT NULL,                 -- log index / vout / 0
  address         TEXT NOT NULL,
  user_id         UUID NOT NULL REFERENCES users(id),
  asset           asset NOT NULL,
  amount          NUMERIC(78,0) NOT NULL,
  transaction_id  UUID REFERENCES transactions(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chain, tx_hash, output_index)
);

-- Block cursors for block-scanning chains
CREATE TABLE chain_cursors (
  chain       chain PRIMARY KEY,
  last_block  BIGINT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Internal sweeps / gas top-ups (not user visible)
CREATE TABLE sweeps (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain       chain NOT NULL,
  kind        TEXT NOT NULL,                        -- 'SWEEP' | 'GAS_TOPUP'
  from_address TEXT NOT NULL,
  to_address  TEXT NOT NULL,
  asset       TEXT NOT NULL,
  amount      NUMERIC(78,0) NOT NULL,
  tx_hash     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID,
  action      TEXT NOT NULL,
  ip          TEXT,
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
