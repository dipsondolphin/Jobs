ALTER TABLE identity.api_keys ADD COLUMN IF NOT EXISTS quota_per_day integer NOT NULL DEFAULT 1000;

CREATE TABLE IF NOT EXISTS identity.api_key_usage (
  key_id text NOT NULL,
  day date NOT NULL,
  issued integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key_id, day)
);

CREATE TABLE IF NOT EXISTS identity.api_key_events (
  id text PRIMARY KEY,
  key_id text NOT NULL,
  action text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
