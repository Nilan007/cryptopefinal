-- 006: Support up to 3 connected wallets per user (Wallet 1, Wallet 2, Wallet 3)
ALTER TABLE linked_wallets
  ADD COLUMN IF NOT EXISTS wallet_slot SMALLINT NOT NULL DEFAULT 1 CHECK (wallet_slot BETWEEN 1 AND 3);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'linked_wallets_user_id_chain_key'
  ) THEN
    ALTER TABLE linked_wallets DROP CONSTRAINT linked_wallets_user_id_chain_key;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'linked_wallets_user_slot_chain_key'
  ) THEN
    ALTER TABLE linked_wallets
      ADD CONSTRAINT linked_wallets_user_slot_chain_key UNIQUE (user_id, wallet_slot, chain);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS linked_wallets_user_slot_idx ON linked_wallets (user_id, wallet_slot);
