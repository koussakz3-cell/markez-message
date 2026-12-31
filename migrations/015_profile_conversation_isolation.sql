-- Migration 015: bind conversation membership and messages to a profile.
-- Existing rows are assigned to each account's currently active profile.
BEGIN;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS profile_id UUID;
UPDATE conversation_members cm
SET profile_id = COALESCE(
  (SELECT a.active_profile_id FROM accounts a WHERE a.id=cm.user_id),
  (SELECT p.id FROM profiles p WHERE p.account_id=cm.user_id ORDER BY p.created_at,p.id LIMIT 1)
)
WHERE cm.profile_id IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM conversation_members WHERE profile_id IS NULL) THEN
    RAISE EXCEPTION 'PROFILE_MEMBERSHIP_BACKFILL_FAILED';
  END IF;
END $$;
ALTER TABLE conversation_members ALTER COLUMN profile_id SET NOT NULL;
ALTER TABLE conversation_members DROP CONSTRAINT IF EXISTS conversation_members_pkey;
ALTER TABLE conversation_members ADD CONSTRAINT conversation_members_pkey PRIMARY KEY(conversation_id,profile_id);
CREATE UNIQUE INDEX IF NOT EXISTS conversation_members_conversation_user_unique ON conversation_members(conversation_id,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_id_account_unique ON profiles(id, account_id);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='conversation_members_profile_owner_fk' AND conrelid='conversation_members'::regclass) THEN
    ALTER TABLE conversation_members
      ADD CONSTRAINT conversation_members_profile_owner_fk
      FOREIGN KEY (profile_id,user_id) REFERENCES profiles(id,account_id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS conversation_members_profile_idx ON conversation_members(profile_id,conversation_id);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS profile_id UUID;
UPDATE messages m
SET profile_id = cm.profile_id
FROM conversation_members cm
WHERE cm.conversation_id=m.conversation_id
  AND cm.user_id=m.sender_user_id
  AND m.profile_id IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM messages WHERE profile_id IS NULL) THEN
    RAISE EXCEPTION 'MESSAGE_PROFILE_BACKFILL_FAILED';
  END IF;
END $$;
ALTER TABLE messages ALTER COLUMN profile_id SET NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='messages_profile_owner_fk' AND conrelid='messages'::regclass) THEN
    ALTER TABLE messages
      ADD CONSTRAINT messages_profile_owner_fk
      FOREIGN KEY (profile_id,sender_user_id) REFERENCES profiles(id,account_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS messages_profile_conversation_idx ON messages(profile_id,conversation_id,created_at DESC);
COMMIT;
