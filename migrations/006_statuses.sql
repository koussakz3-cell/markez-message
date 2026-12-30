-- Migration 006: statuts textuels visibles uniquement aux contacts directs choisis.
BEGIN;

CREATE TABLE IF NOT EXISTS statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 200),
  background_color TEXT NOT NULL DEFAULT '#00c896'
    CHECK (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  CHECK (expires_at > created_at)
);

CREATE TABLE IF NOT EXISTS status_recipients (
  status_id UUID NOT NULL REFERENCES statuses(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (status_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS statuses_author_expiry_idx
  ON statuses (author_user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS status_recipients_user_idx
  ON status_recipients (recipient_user_id, status_id);

COMMIT;
