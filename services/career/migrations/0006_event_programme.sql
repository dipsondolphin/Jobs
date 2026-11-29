CREATE TABLE IF NOT EXISTS career.event_sessions (
  id text PRIMARY KEY,
  event_id text NOT NULL,
  title text NOT NULL,
  speaker text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS career.event_booths (
  id text PRIMARY KEY,
  event_id text NOT NULL,
  name text NOT NULL,
  description text,
  url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
