-- Migration 008: manual payment requests and Premium subscription state.
BEGIN;
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('orange', 'momo')),
  reference TEXT NOT NULL CHECK (length(trim(reference)) BETWEEN 6 AND 40),
  amount_xaf INTEGER NOT NULL DEFAULT 3000 CHECK (amount_xaf = 3000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'refused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  UNIQUE (method, reference)
);
CREATE INDEX IF NOT EXISTS payment_requests_account_created_idx
  ON payment_requests(account_id, created_at DESC);
COMMIT;
