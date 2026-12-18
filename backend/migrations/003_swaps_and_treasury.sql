-- Crypto-to-Fiat Swaps sent to Treasury Wallet + Admin Verification & Payout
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
  payout_details      TEXT,                         -- UPI ID / Bank / IBAN
  from_address        TEXT,
  treasury_address    TEXT NOT NULL,
  tx_hash             TEXT,
  treasury_verified   BOOLEAN NOT NULL DEFAULT false,
  verify_message      TEXT,
  verified_at         TIMESTAMPTZ,
  status              TEXT NOT NULL DEFAULT 'PENDING_VERIFY', -- PENDING_VERIFY | VERIFIED | COMPLETED | FAILED
  admin_note          TEXT,
  reviewed_by         UUID REFERENCES users(id),
  reviewed_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS swaps_user_idx ON swaps (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS swaps_status_idx ON swaps (status, created_at DESC);
