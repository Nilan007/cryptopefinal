-- Rollback for 008_profile_photo_and_gold.sql
-- Removes ONLY the additive tables and columns introduced in migration 008.

DROP TABLE IF EXISTS admin_audit_logs;
DROP TABLE IF EXISTS gold_redemptions;
DROP TABLE IF EXISTS gold_ledger;
DROP TABLE IF EXISTS gold_lots;
DROP TABLE IF EXISTS gold_deposits;
DROP TABLE IF EXISTS gold_quotes;
DROP TABLE IF EXISTS gold_prices;
DROP TABLE IF EXISTS gold_settings;

ALTER TABLE users
  DROP COLUMN IF EXISTS gold_payout_hold_until,
  DROP COLUMN IF EXISTS gold_payout_address_pending,
  DROP COLUMN IF EXISTS gold_payout_address,
  DROP COLUMN IF EXISTS gold_terms_accepted_at,
  DROP COLUMN IF EXISTS avatar_mime,
  DROP COLUMN IF EXISTS avatar_data;

DELETE FROM schema_migrations WHERE name = '008_profile_photo_and_gold.sql';
