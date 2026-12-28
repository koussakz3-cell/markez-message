-- Migration 001: noyau des comptes, profils, conversations et sessions.
-- Migration additive et idempotente. À tester sur une copie avant tout usage distant.
-- Ne modifie ni ne supprime les tables messages / conversation_members existantes.

BEGIN;

CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 TEXT NOT NULL UNIQUE
    CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  password_hash TEXT NOT NULL CHECK (length(password_hash) >= 20),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'pending_closure')),
  phone_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 60),
  avatar_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profiles_account_idx ON profiles(account_id);

CREATE OR REPLACE FUNCTION enforce_max_three_profiles()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE profile_count INTEGER;
BEGIN
  PERFORM 1 FROM accounts WHERE id = NEW.account_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_ACCOUNT_NOT_FOUND';
  END IF;
  SELECT count(*) INTO profile_count
    FROM profiles WHERE account_id = NEW.account_id
      AND (TG_OP = 'INSERT' OR id <> NEW.id);
  IF profile_count >= 3 THEN
    RAISE EXCEPTION 'PROFILE_LIMIT_REACHED';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_max_three ON profiles;
DROP TRIGGER IF EXISTS profiles_max_three ON profiles;
CREATE TRIGGER profiles_max_three
BEFORE INSERT OR UPDATE OF account_id ON profiles
FOR EACH ROW EXECUTE FUNCTION enforce_max_three_profiles();

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('direct', 'group')),
  title TEXT CHECK (title IS NULL OR length(trim(title)) BETWEEN 1 AND 80),
  created_by UUID NOT NULL REFERENCES accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS title TEXT;

CREATE INDEX IF NOT EXISTS conversations_updated_idx
  ON conversations(updated_at DESC);

CREATE TABLE IF NOT EXISTS refresh_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);
CREATE INDEX IF NOT EXISTS refresh_sessions_account_idx
  ON refresh_sessions(account_id, expires_at DESC);

COMMIT;
