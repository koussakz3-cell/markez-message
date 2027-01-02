-- Migration 025: validation SMS avant création de compte.
BEGIN;

CREATE TABLE IF NOT EXISTS phone_verification_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 TEXT NOT NULL CHECK (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  CHECK (expires_at > created_at),
  CHECK (consumed_at IS NULL OR verified_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS phone_verification_phone_created_idx
  ON phone_verification_challenges(phone_e164, created_at DESC);
CREATE INDEX IF NOT EXISTS phone_verification_expiry_idx
  ON phone_verification_challenges(expires_at);

COMMIT;
