-- Additive migration: expand wallet slots from 3 to 4 so every user can link all 4 networks (BTC, BNB/BSC, SOL, TRON)
DO $$
DECLARE
  con_name TEXT;
BEGIN
  SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
   WHERE t.relname = 'linked_wallets'
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) ILIKE '%wallet_slot%';
  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE linked_wallets DROP CONSTRAINT %I', con_name);
  END IF;
END $$;

ALTER TABLE linked_wallets
  ADD CONSTRAINT linked_wallets_wallet_slot_check CHECK (wallet_slot BETWEEN 1 AND 4);
