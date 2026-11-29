CREATE TABLE IF NOT EXISTS career.assessments (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  kind text NOT NULL DEFAULT 'readiness',
  score integer NOT NULL,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
