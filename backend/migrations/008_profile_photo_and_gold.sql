-- ============================================================================
-- 008: Additive migration for Profile Photo Upload & Investment > Gold Module
-- Additive ONLY: new nullable columns and new tables. Zero existing data touched.
-- ============================================================================

-- 1. Profile photo binary storage + Gold terms acceptance (nullable additive columns)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_data BYTEA,
  ADD COLUMN IF NOT EXISTS avatar_mime TEXT,
  ADD COLUMN IF NOT EXISTS gold_terms_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS gold_payout_address TEXT,
  ADD COLUMN IF NOT EXISTS gold_payout_address_pending TEXT,
  ADD COLUMN IF NOT EXISTS gold_payout_hold_until TIMESTAMPTZ;

-- 2. Gold Global & Country Settings (Admin-controlled, Gold behind on/off switch)
CREATE TABLE IF NOT EXISTS gold_settings (
  id                       INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled                  BOOLEAN NOT NULL DEFAULT false,
  buying_paused            BOOLEAN NOT NULL DEFAULT false,
  physical_gold_held_ug    BIGINT NOT NULL DEFAULT 0 CHECK (physical_gold_held_ug >= 0),
  quote_ttl_seconds        INTEGER NOT NULL DEFAULT 900,
  price_max_age_seconds    INTEGER NOT NULL DEFAULT 600,
  price_source             TEXT NOT NULL DEFAULT 'goldapi',
  default_buy_margin_bps   INTEGER NOT NULL DEFAULT 150,   -- 1.50%
  default_sell_margin_bps  INTEGER NOT NULL DEFAULT 150,   -- 1.50%
  default_tax_bps          INTEGER NOT NULL DEFAULT 300,   -- 3.00% GST default
  redeem_fee_bps           INTEGER NOT NULL DEFAULT 50,    -- 0.50%
  min_buy_inr              NUMERIC(14,2) NOT NULL DEFAULT 10.00,
  max_buy_inr              NUMERIC(14,2) NOT NULL DEFAULT 500000.00,
  kyc_required_above_inr   NUMERIC(14,2) NOT NULL DEFAULT 50000.00,
  receiving_addresses      JSONB NOT NULL DEFAULT '{"BSC":"0x677d689122b4f25e275b2e8c0ea390c1aee1447c","TRON":"TUo8zjEBd58XzucYgRFeaSPaDG4oxBti1A"}'::jsonb,
  pending_address_change   JSONB,
  country_rules            JSONB NOT NULL DEFAULT '{"IN":{"enabled":true,"buyMarginBps":150,"sellMarginBps":150,"taxBps":300,"minInr":10},"AE":{"enabled":true,"buyMarginBps":150,"sellMarginBps":150,"taxBps":0,"minInr":10},"US":{"enabled":true,"buyMarginBps":150,"sellMarginBps":150,"taxBps":0,"minInr":10},"GB":{"enabled":true,"buyMarginBps":150,"sellMarginBps":150,"taxBps":0,"minInr":10},"SG":{"enabled":true,"buyMarginBps":150,"sellMarginBps":150,"taxBps":0,"minInr":10}}'::jsonb,
  coin_rules               JSONB NOT NULL DEFAULT '{"BNB_BSC":{"enabled":true,"minInr":10,"confirmations":10},"USDT_BSC":{"enabled":true,"minInr":10,"confirmations":10},"USDT_TRON":{"enabled":true,"minInr":10,"confirmations":19}}'::jsonb,
  updated_by               UUID REFERENCES users(id),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO gold_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3. Live Gold Prices History (Server-fetched from licensed API; never fake)
CREATE TABLE IF NOT EXISTS gold_prices (
  id                  BIGSERIAL PRIMARY KEY,
  source              TEXT NOT NULL,
  xau_usd_per_oz      NUMERIC(18,6) NOT NULL,
  usd_per_gram_24k    NUMERIC(18,6) NOT NULL,
  fetched_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gold_prices_fetched_idx ON gold_prices (fetched_at DESC);

-- 4. Locked 15-Minute Buy Quotes (gold stored as integer micrograms: 1 mg = 1000 ug, 1 g = 1,000,000 ug)
CREATE TABLE IF NOT EXISTS gold_quotes (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  country_code        TEXT NOT NULL,
  currency_code       TEXT NOT NULL,
  coin                TEXT NOT NULL CHECK (coin IN ('BNB', 'USDT')),
  network             TEXT NOT NULL CHECK (network IN ('BSC', 'TRON')),
  local_amount        NUMERIC(20,2) NOT NULL CHECK (local_amount > 0),
  usd_amount          NUMERIC(20,6) NOT NULL,
  coin_usd_price      NUMERIC(20,6) NOT NULL,
  coin_amount         NUMERIC(24,8) NOT NULL CHECK (coin_amount > 0),
  est_network_fee_usd NUMERIC(14,6) NOT NULL DEFAULT 0,
  xau_usd_per_oz      NUMERIC(18,6) NOT NULL,
  fx_rate             NUMERIC(18,6) NOT NULL,
  price_per_gram_local NUMERIC(20,4) NOT NULL,
  margin_bps          INTEGER NOT NULL DEFAULT 0,
  tax_bps             INTEGER NOT NULL DEFAULT 0,
  gold_ug             BIGINT NOT NULL CHECK (gold_ug > 0),
  receiving_address   TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'LOCKED' CHECK (status IN ('LOCKED', 'USED', 'EXPIRED', 'CANCELLED')),
  expires_at          TIMESTAMPTZ NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gold_quotes_user_idx ON gold_quotes (user_id, created_at DESC);

-- 5. Gold Deposits (Single-use tx_hash uniqueness; credited ONLY after admin approval)
CREATE TABLE IF NOT EXISTS gold_deposits (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cpay_gold_id            TEXT NOT NULL UNIQUE,
  quote_id                UUID NOT NULL REFERENCES gold_quotes(id),
  user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  country_code            TEXT NOT NULL,
  currency_code           TEXT NOT NULL,
  coin                    TEXT NOT NULL CHECK (coin IN ('BNB', 'USDT')),
  network                 TEXT NOT NULL CHECK (network IN ('BSC', 'TRON')),
  expected_coin_amount    NUMERIC(24,8) NOT NULL,
  received_coin_amount    NUMERIC(24,8),
  local_amount            NUMERIC(20,2) NOT NULL,
  quoted_price_per_g      NUMERIC(20,4) NOT NULL,
  quoted_gold_ug          BIGINT NOT NULL CHECK (quoted_gold_ug > 0),
  recalculated_gold_ug    BIGINT,
  user_accepted_recalc    BOOLEAN,
  sending_address         TEXT NOT NULL,
  receiving_address       TEXT NOT NULL,
  payout_address          TEXT NOT NULL,
  tx_hash                 TEXT NOT NULL,
  screenshot_data         BYTEA,
  screenshot_mime         TEXT,
  onchain_verified        BOOLEAN NOT NULL DEFAULT false,
  onchain_confirmations   INTEGER NOT NULL DEFAULT 0,
  onchain_contract        TEXT,
  onchain_message         TEXT,
  status                  TEXT NOT NULL DEFAULT 'SUBMITTED'
                          CHECK (status IN ('AWAITING_PAYMENT', 'SUBMITTED', 'VERIFYING', 'APPROVED', 'REJECTED', 'EXPIRED', 'AMOUNT_MISMATCH', 'REFUNDED')),
  reject_reason           TEXT,
  idempotency_key         TEXT,
  reviewed_by             UUID REFERENCES users(id),
  reviewed_at             TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS gold_deposits_tx_hash_uniq ON gold_deposits (lower(tx_hash));
CREATE INDEX IF NOT EXISTS gold_deposits_user_idx ON gold_deposits (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gold_deposits_status_idx ON gold_deposits (status, created_at DESC);

-- 6. Gold Lots (Tracks each approved purchase by coin/network for lot-based redemption)
CREATE TABLE IF NOT EXISTS gold_lots (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deposit_id          UUID NOT NULL UNIQUE REFERENCES gold_deposits(id),
  coin                TEXT NOT NULL CHECK (coin IN ('BNB', 'USDT')),
  network             TEXT NOT NULL CHECK (network IN ('BSC', 'TRON')),
  payout_address      TEXT NOT NULL,
  original_gold_ug    BIGINT NOT NULL CHECK (original_gold_ug > 0),
  remaining_gold_ug   BIGINT NOT NULL CHECK (remaining_gold_ug >= 0),
  locked_gold_ug      BIGINT NOT NULL DEFAULT 0 CHECK (locked_gold_ug >= 0),
  invested_local      NUMERIC(20,2) NOT NULL,
  currency_code       TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gold_lots_user_idx ON gold_lots (user_id, created_at DESC);

-- 7. Append-Only Gold Ledger (Balance = SUM(delta_ug); NEVER update/delete rows)
CREATE TABLE IF NOT EXISTS gold_ledger (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_type          TEXT NOT NULL CHECK (entry_type IN ('BUY_CREDIT', 'REDEEM_LOCK', 'REDEEM_UNLOCK', 'REDEEM_DEBIT', 'CORRECTION')),
  delta_ug            BIGINT NOT NULL,
  ref_type            TEXT NOT NULL,
  ref_id              UUID NOT NULL,
  note                TEXT,
  created_by          UUID REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (entry_type, ref_type, ref_id)
);
CREATE INDEX IF NOT EXISTS gold_ledger_user_idx ON gold_ledger (user_id, created_at DESC);

-- 8. Gold Redemptions (Lot-based, locked immediately on request)
CREATE TABLE IF NOT EXISTS gold_redemptions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cpay_redeem_id      TEXT NOT NULL UNIQUE,
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lot_id              UUID NOT NULL REFERENCES gold_lots(id),
  coin                TEXT NOT NULL CHECK (coin IN ('BNB', 'USDT')),
  network             TEXT NOT NULL CHECK (network IN ('BSC', 'TRON')),
  gold_ug             BIGINT NOT NULL CHECK (gold_ug > 0),
  sell_price_per_g    NUMERIC(20,4) NOT NULL,
  currency_code       TEXT NOT NULL,
  gross_local         NUMERIC(20,2) NOT NULL,
  fee_bps             INTEGER NOT NULL DEFAULT 0,
  net_local           NUMERIC(20,2) NOT NULL,
  payable_coin_amount NUMERIC(24,8) NOT NULL CHECK (payable_coin_amount > 0),
  payout_address      TEXT NOT NULL,
  payout_tx_hash      TEXT,
  payout_verified     BOOLEAN NOT NULL DEFAULT false,
  status              TEXT NOT NULL DEFAULT 'REQUESTED'
                      CHECK (status IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PAID', 'REJECTED')),
  reject_reason       TEXT,
  idempotency_key     TEXT,
  reviewed_by         UUID REFERENCES users(id),
  reviewed_at         TIMESTAMPTZ,
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS gold_redemptions_user_idx ON gold_redemptions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gold_redemptions_status_idx ON gold_redemptions (status, created_at DESC);

-- 9. Admin Audit Logs (Gold & Admin sensitive actions — matches existing schema if present)
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id                  BIGSERIAL PRIMARY KEY,
  admin_id            UUID REFERENCES users(id),
  action              TEXT NOT NULL,
  entity_type         TEXT,
  entity_id           TEXT,
  meta                JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_logs_created_idx ON admin_audit_logs (created_at DESC);

-- Enable Row Level Security on all new tables
ALTER TABLE gold_settings     ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_prices       ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_quotes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_deposits     ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_lots         ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_ledger       ENABLE ROW LEVEL SECURITY;
ALTER TABLE gold_redemptions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_logs  ENABLE ROW LEVEL SECURITY;
