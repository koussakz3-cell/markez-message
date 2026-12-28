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
-- Add users, profiles (maximum 3 per account), conversations,
-- delivery_receipts, devices, subscriptions, payment_events and audit_events.
-- conversation_members is defined below; add foreign keys only after the
-- corresponding users and conversations tables have safe migrations.

-- Explicit conversation membership is required before a message can be accepted.
-- This table intentionally has no foreign key to accounts/conversations yet:
-- those core tables are not implemented in this starter and must be migrated
-- without destroying existing message data.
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
