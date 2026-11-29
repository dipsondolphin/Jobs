CREATE TABLE IF NOT EXISTS search.saved_searches (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  name text NOT NULL,
  query jsonb NOT NULL,
  alert_enabled boolean NOT NULL DEFAULT true,
  frequency text NOT NULL DEFAULT 'daily',
  last_run_at timestamptz,
  last_match_count integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS saved_searches_user_idx ON search.saved_searches (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS saved_searches_due_idx ON search.saved_searches (last_run_at) WHERE alert_enabled = true;
