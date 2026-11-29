CREATE TABLE IF NOT EXISTS identity.consents (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  kind text NOT NULL,
  version text NOT NULL,
  granted boolean NOT NULL,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consents_user_idx ON identity.consents (user_id, kind, created_at DESC);

CREATE TABLE IF NOT EXISTS identity.dsar_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  type text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
