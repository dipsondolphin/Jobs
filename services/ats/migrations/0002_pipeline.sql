CREATE TABLE IF NOT EXISTS ats.stage_events (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  from_stage text,
  to_stage text NOT NULL,
  actor_id text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stage_events_app_idx ON ats.stage_events (application_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ats.talent_pools (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  name text NOT NULL,
  description text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ats.talent_pool_members (
  pool_id text NOT NULL,
  candidate_id text NOT NULL,
  added_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pool_id, candidate_id)
);

CREATE TABLE IF NOT EXISTS ats.candidate_tags (
  organisation_id text NOT NULL,
  candidate_id text NOT NULL,
  tag text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organisation_id, candidate_id, tag)
);

CREATE TABLE IF NOT EXISTS ats.scorecards (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  organisation_id text NOT NULL,
  interviewer_id text NOT NULL,
  stage text NOT NULL,
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  recommendation text NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.automation_rules (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  name text NOT NULL,
  trigger text NOT NULL DEFAULT 'stage_changed',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.onboarding_tasks (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  organisation_id text NOT NULL,
  title text NOT NULL,
  due_at timestamptz,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
