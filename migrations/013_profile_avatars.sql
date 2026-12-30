-- Migration 013: profile-owned avatar blobs.
BEGIN;
CREATE TABLE IF NOT EXISTS profile_avatars (
  profile_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
  image_data BYTEA NOT NULL CHECK (octet_length(image_data) BETWEEN 1 AND 300000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
