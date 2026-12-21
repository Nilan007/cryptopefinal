-- Additive migration: encrypted/sanitized government ID proof document upload during sign-up
-- + enable 24K Gold Investment switch (admin can toggle ON/OFF anytime in Admin Panel)

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS id_proof_doc_data BYTEA,
  ADD COLUMN IF NOT EXISTS id_proof_doc_mime TEXT,
  ADD COLUMN IF NOT EXISTS id_proof_doc_uploaded_at TIMESTAMPTZ;

UPDATE gold_settings SET enabled = true, updated_at = now() WHERE id = 1;
