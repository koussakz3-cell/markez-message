-- Migration 024: creator channels, subscriptions and channel publications.
BEGIN;
CREATE TABLE IF NOT EXISTS channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 50),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS channels_created_idx ON channels(created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS channels_owner_idx ON channels(owner_id) WHERE deleted_at IS NULL;
ALTER TABLE channels ADD CONSTRAINT channels_id_owner_unique UNIQUE(id,owner_id);
CREATE TABLE IF NOT EXISTS channel_subscriptions (
  channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(channel_id,user_id)
);
CREATE INDEX IF NOT EXISTS channel_subscriptions_user_idx ON channel_subscriptions(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS channel_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT channel_posts_author_owner_fk FOREIGN KEY (channel_id,author_id)
    REFERENCES channels(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS channel_posts_feed_idx ON channel_posts(channel_id,created_at DESC) WHERE deleted_at IS NULL;
COMMIT;
