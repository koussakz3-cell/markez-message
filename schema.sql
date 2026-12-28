CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
  sender_user_id UUID NOT NULL,
  client_message_id UUID NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN
    ('accepted_by_server', 'delivered', 'read')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sender_user_id, client_message_id)
);

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON messages (conversation_id, created_at DESC);

-- Production TODO:
-- Add users, profiles (maximum 3 per account), conversation_members,
-- delivery_receipts, devices, subscriptions, payment_events and audit_events.
-- Enforce conversation membership with server-side authorization and DB constraints.
