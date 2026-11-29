CREATE TABLE IF NOT EXISTS ats.interview_plans (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  name text NOT NULL,
  stages jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
