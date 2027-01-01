-- Migration 023: privacy-preserving aggregate analytics for Creator dashboard.
BEGIN;
CREATE TABLE IF NOT EXISTS creator_analytics_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('visit','premium_view','subscription_attempt')),
  visitor_hash CHAR(64) NOT NULL CHECK (visitor_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS creator_analytics_event_type_created_idx
  ON creator_analytics_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_analytics_visitor_idx
  ON creator_analytics_events(visitor_hash);
COMMIT;
