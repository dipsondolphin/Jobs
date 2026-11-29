ALTER TABLE jobs.jobs ADD COLUMN IF NOT EXISTS publish_at timestamptz;
ALTER TABLE jobs.jobs ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved';
ALTER TABLE jobs.jobs ADD COLUMN IF NOT EXISTS approved_by text;
ALTER TABLE jobs.jobs ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE jobs.jobs ADD COLUMN IF NOT EXISTS duplicate_hash text;
CREATE INDEX IF NOT EXISTS jobs_duplicate_idx ON jobs.jobs (duplicate_hash) WHERE duplicate_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS jobs.job_translations (
  job_id text NOT NULL,
  locale text NOT NULL,
  title text NOT NULL,
  summary text,
  description text,
  requirements text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, locale)
);
