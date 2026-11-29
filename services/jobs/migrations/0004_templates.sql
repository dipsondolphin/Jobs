CREATE TABLE IF NOT EXISTS jobs.job_templates (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  name text NOT NULL,
  payload jsonb NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_templates_org_idx ON jobs.job_templates (organisation_id, created_at DESC);
