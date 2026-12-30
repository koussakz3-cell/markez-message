-- MARKEZ MESSAGE — noyau PostgreSQL.
-- Ce fichier est destiné à une base neuve ou à une base dont l'état a été vérifié.
-- Les migrations de production doivent être exécutées séparément et après sauvegarde.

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

-- Verrouille la ligne du compte pendant le comptage afin d'éviter
-- que deux créations simultanées dépassent la limite de trois profils.
CREATE OR REPLACE FUNCTION enforce_max_three_profiles()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  profile_count INTEGER;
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

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
  sender_user_id UUID NOT NULL,
  client_message_id UUID NOT NULL,
  body TEXT NOT NULL,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_data BYTEA,
  attachment_size INTEGER CHECK (attachment_size IS NULL OR attachment_size BETWEEN 1 AND 3000000),
  deleted_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN
    ('accepted_by_server', 'delivered', 'read')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sender_user_id, client_message_id)
);

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON messages (conversation_id, created_at DESC);

-- Membership remains without foreign keys in this additive foundation step:
-- before adding them to an existing deployment, orphan rows must be checked
-- and resolved explicitly, never deleted automatically.
CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id UUID NOT NULL,
  user_id UUID NOT NULL,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK (role IN ('member', 'admin')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS conversation_members_user_idx
  ON conversation_members (user_id, conversation_id);

-- Accusés individuels : chaque destinataire ne peut confirmer que ses propres messages reçus.
CREATE TABLE IF NOT EXISTS message_receipts (
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, recipient_user_id),
  CHECK (read_at IS NULL OR read_at >= delivered_at)
);

-- Une réaction par utilisateur et par message.
CREATE TABLE IF NOT EXISTS message_reactions (
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (emoji IN ('👍', '❤️', '😂', '😮', '😢', '🙏')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS message_reactions_message_idx
  ON message_reactions (message_id);

CREATE INDEX IF NOT EXISTS message_receipts_recipient_idx
  ON message_receipts (recipient_user_id, delivered_at DESC);
