-- Migration 012: user-specific hidden conversations.
BEGIN;
CREATE TABLE IF NOT EXISTS hidden_conversations (
 user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 hidden_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS hidden_conversations_conversation_idx ON hidden_conversations(conversation_id);
COMMIT;
