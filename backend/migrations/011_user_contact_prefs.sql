-- Additive migration: permanent server-side storage for contact nicknames, wallet tags, and hidden contacts
CREATE TABLE IF NOT EXISTS user_contact_prefs (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_key TEXT NOT NULL,
  nickname TEXT,
  wallet_tag TEXT,
  hidden BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, contact_key)
);

CREATE INDEX IF NOT EXISTS idx_user_contact_prefs_user ON user_contact_prefs (user_id);

-- Enforce Row Level Security (100% consistent with our 18 other Supabase tables)
ALTER TABLE user_contact_prefs ENABLE ROW LEVEL SECURITY;
