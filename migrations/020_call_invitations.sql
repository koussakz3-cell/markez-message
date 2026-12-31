-- Migration 020: persistent, profile-scoped incoming call invitations.
BEGIN;
CREATE TABLE IF NOT EXISTS call_invitations (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  caller_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  caller_profile_id UUID NOT NULL,
  recipient_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_profile_id UUID NOT NULL,
  call_data JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','declined','missed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (caller_user_id <> recipient_user_id),
  CHECK (expires_at > created_at),
  FOREIGN KEY (caller_profile_id, caller_user_id) REFERENCES profiles(id,account_id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_profile_id, recipient_user_id) REFERENCES profiles(id,account_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS call_invitations_recipient_pending_idx
  ON call_invitations(recipient_profile_id, expires_at DESC)
  WHERE status='pending';
CREATE INDEX IF NOT EXISTS call_invitations_caller_idx
  ON call_invitations(caller_profile_id, created_at DESC);
COMMIT;
