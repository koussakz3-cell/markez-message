-- Migration 014: persist the selected profile for each authenticated account.
BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS active_profile_id UUID;
UPDATE accounts a
SET active_profile_id = (
  SELECT p.id FROM profiles p
  WHERE p.account_id = a.id
  ORDER BY p.created_at, p.id
  LIMIT 1
)
WHERE a.active_profile_id IS NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'accounts_active_profile_fk'
      AND conrelid = 'accounts'::regclass
  ) THEN
    ALTER TABLE accounts
      ADD CONSTRAINT accounts_active_profile_fk
      FOREIGN KEY (active_profile_id) REFERENCES profiles(id)
      ON DELETE SET NULL;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS accounts_active_profile_idx ON accounts(active_profile_id);
COMMIT;
