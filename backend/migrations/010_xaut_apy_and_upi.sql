-- Additive migration: XAUt daily APY tracking + Crypto/UPI payout details
ALTER TABLE gold_deposits
  ADD COLUMN IF NOT EXISTS payout_upi TEXT;

ALTER TABLE gold_lots
  ADD COLUMN IF NOT EXISTS payout_upi TEXT;

ALTER TABLE gold_redemptions
  ADD COLUMN IF NOT EXISTS payout_upi TEXT,
  ADD COLUMN IF NOT EXISTS days_held INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS apy_bps INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS yield_ug BIGINT NOT NULL DEFAULT 0;

-- Ensure gold_settings uses live CoinGecko XAUt source & is enabled
UPDATE gold_settings
   SET price_source = 'coingecko-xaut',
       enabled = true,
       updated_at = now()
 WHERE id = 1;
