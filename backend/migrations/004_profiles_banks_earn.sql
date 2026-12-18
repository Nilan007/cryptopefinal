-- Profile gender + custom avatar photo, and Country-based Bank / UPI payout accounts
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS gender TEXT DEFAULT 'male',
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;

CREATE TABLE IF NOT EXISTS payout_methods (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  country_code    TEXT NOT NULL DEFAULT 'IN',
  currency_code   TEXT NOT NULL DEFAULT 'INR',
  method_type     TEXT NOT NULL DEFAULT 'UPI',   -- 'UPI' | 'BANK' | 'IBAN' | 'ACH' | 'FPS'
  account_holder  TEXT NOT NULL,
  upi_id          TEXT,
  upi_qr_data     TEXT,
  bank_name       TEXT,
  account_number  TEXT,
  routing_code    TEXT,                          -- IFSC / SWIFT / IBAN / Sort Code / BSB / ABA
  is_default      BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payout_methods_user_idx ON payout_methods (user_id, created_at DESC);
