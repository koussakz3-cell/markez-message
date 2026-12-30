-- Migration 007: preferences, contact blocks and abuse reports.
BEGIN;
CREATE TABLE IF NOT EXISTS account_preferences (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  discoverable BOOLEAN NOT NULL DEFAULT true,
  hide_presence BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS contact_blocks (
  blocker_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  CHECK (blocker_user_id <> blocked_user_id)
);
CREATE INDEX IF NOT EXISTS contact_blocks_blocked_idx ON contact_blocks(blocked_user_id, blocker_user_id);
CREATE TABLE IF NOT EXISTS abuse_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 80),
  message_excerpt JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reporter_user_id <> reported_user_id)
);
CREATE INDEX IF NOT EXISTS abuse_reports_created_idx ON abuse_reports(created_at DESC);
COMMIT;
