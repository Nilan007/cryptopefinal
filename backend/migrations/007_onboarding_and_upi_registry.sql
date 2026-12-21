-- 007: Conversational 10-step onboarding fields, unique email hash, and permanent UPI ID registry
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS country_dial_code TEXT,
  ADD COLUMN IF NOT EXISTS email_hash TEXT,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_step SMALLINT NOT NULL DEFAULT 1;

-- Existing users who already completed setup keep their current behavior (skip onboarding)
UPDATE users
   SET onboarding_completed = true,
       onboarding_step = 10
 WHERE pay_id IS NOT NULL
   AND name IS NOT NULL
   AND onboarding_completed = false;

-- Case-insensitive uniqueness on users.pay_id
CREATE UNIQUE INDEX IF NOT EXISTS users_pay_id_lower_uniq ON users (lower(pay_id)) WHERE pay_id IS NOT NULL;

-- Unique email hash across accounts (email_enc remains AES-256-GCM encrypted)
CREATE UNIQUE INDEX IF NOT EXISTS users_email_hash_uniq ON users (email_hash) WHERE email_hash IS NOT NULL;

-- Permanent UPI ID registry: once a handle is claimed by a user, it can NEVER be claimed by anyone else,
-- even if the user later changes it or deletes their account.
CREATE TABLE IF NOT EXISTS reserved_upi_ids (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  handle      TEXT NOT NULL,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS reserved_upi_ids_handle_lower_uniq ON reserved_upi_ids (lower(handle));

-- Backfill any existing user pay_ids into permanent reserved_upi_ids
INSERT INTO reserved_upi_ids (handle, user_id)
SELECT lower(pay_id), id
  FROM users
 WHERE pay_id IS NOT NULL
ON CONFLICT DO NOTHING;

ALTER TABLE reserved_upi_ids ENABLE ROW LEVEL SECURITY;
