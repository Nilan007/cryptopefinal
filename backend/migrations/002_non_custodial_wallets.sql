-- Non-custodial wallet linking (PhonePe-style: Pay ID -> user's own wallet addresses)
ALTER TYPE tx_type ADD VALUE IF NOT EXISTS 'DIRECT';

CREATE TABLE IF NOT EXISTS linked_wallets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chain           chain NOT NULL,
  address         TEXT NOT NULL,
  wallet_provider TEXT NOT NULL DEFAULT 'walletconnect',
  label           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, chain)
);

CREATE INDEX IF NOT EXISTS linked_wallets_address_idx ON linked_wallets (lower(address));
