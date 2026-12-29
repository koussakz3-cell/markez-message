-- Migration 003: suppression logique des messages envoyés.
-- Les lignes restent présentes pour préserver les accusés et l'intégrité des conversations.
BEGIN;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
COMMIT;
