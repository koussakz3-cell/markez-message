-- Migration 016: hide conversations per profile, not per account.
BEGIN;
ALTER TABLE hidden_conversations ADD COLUMN IF NOT EXISTS profile_id UUID;
UPDATE hidden_conversations h
SET profile_id = COALESCE(
  (SELECT a.active_profile_id FROM accounts a WHERE a.id=h.user_id),
  (SELECT p.id FROM profiles p WHERE p.account_id=h.user_id ORDER BY p.created_at,p.id LIMIT 1)
)
WHERE h.profile_id IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM hidden_conversations WHERE profile_id IS NULL) THEN
    RAISE EXCEPTION 'HIDDEN_PROFILE_BACKFILL_FAILED';
  END IF;
END $$;
ALTER TABLE hidden_conversations ALTER COLUMN profile_id SET NOT NULL;
ALTER TABLE hidden_conversations DROP CONSTRAINT IF EXISTS hidden_conversations_pkey;
ALTER TABLE hidden_conversations ADD CONSTRAINT hidden_conversations_pkey PRIMARY KEY(user_id,profile_id,conversation_id);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='hidden_conversations_profile_owner_fk' AND conrelid='hidden_conversations'::regclass) THEN
    ALTER TABLE hidden_conversations
      ADD CONSTRAINT hidden_conversations_profile_owner_fk
      FOREIGN KEY(profile_id,user_id) REFERENCES profiles(id,account_id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS hidden_conversations_profile_idx ON hidden_conversations(profile_id,hidden_at DESC);
COMMIT;
