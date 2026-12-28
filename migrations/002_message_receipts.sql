-- Migration 002: accusés de livraison et de lecture par destinataire.
-- Migration additive : ne supprime ni ne réécrit les messages existants.
BEGIN;

CREATE TABLE IF NOT EXISTS message_receipts (
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, recipient_user_id),
  CHECK (read_at IS NULL OR read_at >= delivered_at)
);

CREATE INDEX IF NOT EXISTS message_receipts_recipient_idx
  ON message_receipts (recipient_user_id, delivered_at DESC);

COMMIT;
