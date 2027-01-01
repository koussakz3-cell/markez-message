-- Migration 021: add private object-storage metadata for photo/video statuses.
-- Binary media is intentionally stored outside PostgreSQL; this table keeps only
-- validated metadata and an opaque storage key.
BEGIN;

ALTER TABLE statuses
  ADD COLUMN IF NOT EXISTS media_kind TEXT,
  ADD COLUMN IF NOT EXISTS media_mime TEXT,
  ADD COLUMN IF NOT EXISTS media_size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS media_object_key TEXT;

ALTER TABLE statuses ALTER COLUMN body DROP NOT NULL;

ALTER TABLE statuses DROP CONSTRAINT IF EXISTS statuses_body_check;
ALTER TABLE statuses DROP CONSTRAINT IF EXISTS statuses_media_kind_check;
ALTER TABLE statuses DROP CONSTRAINT IF EXISTS statuses_media_metadata_check;
ALTER TABLE statuses DROP CONSTRAINT IF EXISTS statuses_content_check;

ALTER TABLE statuses
  ADD CONSTRAINT statuses_content_check CHECK (
    (length(trim(COALESCE(body, ''))) BETWEEN 1 AND 200 AND media_object_key IS NULL
    AND media_kind IS NULL AND media_mime IS NULL AND media_size_bytes IS NULL)
    OR
    (length(trim(COALESCE(body, ''))) = 0
     AND media_kind IN ('image', 'video')
     AND media_mime IS NOT NULL
     AND media_size_bytes BETWEEN 1 AND 104857600
     AND media_object_key IS NOT NULL
     AND length(media_object_key) BETWEEN 16 AND 512)
  );

ALTER TABLE statuses
  ADD CONSTRAINT statuses_media_kind_check
  CHECK (media_kind IS NULL OR media_kind IN ('image', 'video'));

ALTER TABLE statuses
  ADD CONSTRAINT statuses_media_metadata_check CHECK (
    (media_kind IS NULL AND media_mime IS NULL AND media_size_bytes IS NULL AND media_object_key IS NULL)
    OR
    (media_kind IS NOT NULL AND media_mime IS NOT NULL AND media_size_bytes IS NOT NULL AND media_object_key IS NOT NULL)
  );

CREATE UNIQUE INDEX IF NOT EXISTS statuses_media_object_key_uidx
  ON statuses(media_object_key) WHERE media_object_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS statuses_media_expiry_idx
  ON statuses(expires_at) WHERE media_object_key IS NOT NULL;

COMMIT;
