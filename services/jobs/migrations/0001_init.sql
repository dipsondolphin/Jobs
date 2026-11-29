CREATE SCHEMA IF NOT EXISTS jobs;

CREATE TABLE IF NOT EXISTS jobs.jobs (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  tenant_id text,
  created_by text,
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  summary text,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  employment_type text NOT NULL,
  arrangement text NOT NULL,
  experience_level text NOT NULL DEFAULT 'mid',
  industry text,
  occupation text,
  salary_min integer,
  salary_max integer,
  currency char(3),
  salary_period text,
  salary_visible boolean NOT NULL DEFAULT true,
  visa_sponsorship boolean NOT NULL DEFAULT false,
  relocation_support boolean NOT NULL DEFAULT false,
  benefits text[] NOT NULL DEFAULT '{}',
  requirements text[] NOT NULL DEFAULT '{}',
  responsibilities text[] NOT NULL DEFAULT '{}',
  screening_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  application_mode text NOT NULL DEFAULT 'quick_apply',
  external_apply_url text,
  visibility text NOT NULL DEFAULT 'public',
  is_graduate_friendly boolean NOT NULL DEFAULT false,
  accessibility_friendly boolean NOT NULL DEFAULT false,
  view_count integer NOT NULL DEFAULT 0,
  application_count integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  published_at timestamptz,
  closes_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_org_idx ON jobs.jobs (organisation_id, status);
CREATE INDEX IF NOT EXISTS jobs_status_published_idx ON jobs.jobs (status, published_at DESC);
CREATE INDEX IF NOT EXISTS jobs_tenant_idx ON jobs.jobs (tenant_id);
CREATE INDEX IF NOT EXISTS jobs_closes_idx ON jobs.jobs (closes_at) WHERE status = 'published';

CREATE TABLE IF NOT EXISTS jobs.job_locations (
  id bigserial PRIMARY KEY,
  job_id text NOT NULL REFERENCES jobs.jobs(id) ON DELETE CASCADE,
  country char(2) NOT NULL,
  region text,
  city text,
  is_remote boolean NOT NULL DEFAULT false,
  remote_scope text
);
CREATE INDEX IF NOT EXISTS job_locations_job_idx ON jobs.job_locations (job_id);
CREATE INDEX IF NOT EXISTS job_locations_country_idx ON jobs.job_locations (country, city);

CREATE TABLE IF NOT EXISTS jobs.job_skills (
  job_id text NOT NULL REFERENCES jobs.jobs(id) ON DELETE CASCADE,
  skill text NOT NULL,
  PRIMARY KEY (job_id, skill)
);
CREATE INDEX IF NOT EXISTS job_skills_skill_idx ON jobs.job_skills (lower(skill));

CREATE TABLE IF NOT EXISTS jobs.job_versions (
  id text PRIMARY KEY,
  job_id text NOT NULL REFERENCES jobs.jobs(id) ON DELETE CASCADE,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  changed_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_versions_job_idx ON jobs.job_versions (job_id, version DESC);

CREATE TABLE IF NOT EXISTS jobs.company_snapshots (
  organisation_id text PRIMARY KEY,
  name text NOT NULL,
  logo_url text,
  verified boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE INDEX IF NOT EXISTS jobs_outbox_pending_idx ON jobs.outbox_events (available_at) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS jobs.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS jobs.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS jobs.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
