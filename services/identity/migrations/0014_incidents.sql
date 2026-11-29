CREATE TABLE IF NOT EXISTS identity.security_incidents (
  id text PRIMARY KEY,
  title text NOT NULL,
  severity text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  description text,
  affected_count integer,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
