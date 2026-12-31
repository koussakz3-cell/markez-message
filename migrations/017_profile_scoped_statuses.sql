-- Migration 017: scope ephemeral statuses to the author and recipient profiles.
BEGIN;

ALTER TABLE statuses ADD COLUMN IF NOT EXISTS author_profile_id UUID;
UPDATE statuses s
SET author_profile_id = COALESCE(
  (SELECT a.active_profile_id FROM accounts a WHERE a.id=s.author_user_id),
  (SELECT p.id FROM profiles p WHERE p.account_id=s.author_user_id ORDER BY p.created_at,p.id LIMIT 1)
)
WHERE s.author_profile_id IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM statuses WHERE author_profile_id IS NULL) THEN
    RAISE EXCEPTION 'STATUS_AUTHOR_PROFILE_BACKFILL_FAILED';
  END IF;
END $$;
ALTER TABLE statuses ALTER COLUMN author_profile_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='statuses_author_profile_owner_fk' AND conrelid='statuses'::regclass) THEN
    ALTER TABLE statuses
      ADD CONSTRAINT statuses_author_profile_owner_fk
      FOREIGN KEY(author_profile_id,author_user_id) REFERENCES profiles(id,account_id);
  END IF;
END $$;

ALTER TABLE status_recipients ADD COLUMN IF NOT EXISTS recipient_profile_id UUID;
UPDATE status_recipients sr
SET recipient_profile_id = COALESCE(
  (SELECT a.active_profile_id FROM accounts a WHERE a.id=sr.recipient_user_id),
  (SELECT p.id FROM profiles p WHERE p.account_id=sr.recipient_user_id ORDER BY p.created_at,p.id LIMIT 1)
)
WHERE sr.recipient_profile_id IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM status_recipients WHERE recipient_profile_id IS NULL) THEN
    RAISE EXCEPTION 'STATUS_RECIPIENT_PROFILE_BACKFILL_FAILED';
  END IF;
END $$;
ALTER TABLE status_recipients ALTER COLUMN recipient_profile_id SET NOT NULL;
ALTER TABLE status_recipients DROP CONSTRAINT IF EXISTS status_recipients_pkey;
ALTER TABLE status_recipients
  ADD CONSTRAINT status_recipients_pkey PRIMARY KEY(status_id,recipient_profile_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='status_recipients_profile_owner_fk' AND conrelid='status_recipients'::regclass) THEN
    ALTER TABLE status_recipients
      ADD CONSTRAINT status_recipients_profile_owner_fk
      FOREIGN KEY(recipient_profile_id,recipient_user_id) REFERENCES profiles(id,account_id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS statuses_author_profile_expiry_idx ON statuses(author_profile_id,expires_at DESC);
CREATE INDEX IF NOT EXISTS status_recipients_profile_idx ON status_recipients(recipient_profile_id,status_id);
COMMIT;
