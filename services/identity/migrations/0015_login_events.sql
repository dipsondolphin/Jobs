CREATE TABLE IF NOT EXISTS identity.login_events (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  ip text,
  user_agent text,
  new_ip boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
