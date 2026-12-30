-- Migration 005: pièces jointes stockées avec le message.
-- Migration additive et réexécutable : aucune donnée existante n'est supprimée.
BEGIN;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_name TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_type TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_data BYTEA;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_size INTEGER
  CHECK (attachment_size IS NULL OR attachment_size BETWEEN 1 AND 3000000);
COMMIT;
