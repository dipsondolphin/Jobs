ALTER TABLE jobs.jobs ADD COLUMN IF NOT EXISTS preferred_qualifications text[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS jobs.job_reports (
  id text PRIMARY KEY,
  job_id text NOT NULL,
  user_id text,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);
