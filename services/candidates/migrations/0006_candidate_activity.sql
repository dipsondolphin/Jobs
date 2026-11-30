CREATE TABLE IF NOT EXISTS candidates.candidate_activity (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('search', 'view')),
  query text,
  job_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS candidate_activity_user_idx ON candidates.candidate_activity (user_id, type, created_at DESC);
