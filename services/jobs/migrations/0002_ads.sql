CREATE TABLE IF NOT EXISTS jobs.ad_campaigns (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  job_id text NOT NULL REFERENCES jobs.jobs(id) ON DELETE CASCADE,
  name text NOT NULL,
  headline text,
  budget integer NOT NULL DEFAULT 0,
  spent integer NOT NULL DEFAULT 0,
  cpc integer NOT NULL DEFAULT 100,
  impressions integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_campaigns_org_idx ON jobs.ad_campaigns (organisation_id, status);
CREATE INDEX IF NOT EXISTS ad_campaigns_job_idx ON jobs.ad_campaigns (job_id);
