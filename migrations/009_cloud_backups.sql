-- Migration 009: encrypted client-side cloud backups.
-- The server stores opaque ciphertext only; encryption and password handling stay on the client.
BEGIN;
CREATE TABLE IF NOT EXISTS cloud_backups (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  encrypted_data TEXT NOT NULL CHECK (length(encrypted_data) BETWEEN 20 AND 2097152),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
