CREATE SCHEMA IF NOT EXISTS ats;

CREATE TABLE IF NOT EXISTS ats.applications (
  id text PRIMARY KEY,
  job_id text NOT NULL,
  job_title text NOT NULL,
  organisation_id text NOT NULL,
  tenant_id text,
  candidate_id text NOT NULL,
  status text NOT NULL DEFAULT 'submitted',
  stage text NOT NULL DEFAULT 'applied',
  cover_letter text,
  resume_document_id text,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL DEFAULT 'direct',
  rating smallint,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, candidate_id)
);
CREATE INDEX IF NOT EXISTS applications_candidate_idx ON ats.applications (candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS applications_org_idx ON ats.applications (organisation_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS applications_job_idx ON ats.applications (job_id, status);

CREATE TABLE IF NOT EXISTS ats.application_status_history (
  id text PRIMARY KEY,
  application_id text NOT NULL REFERENCES ats.applications(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS status_history_app_idx ON ats.application_status_history (application_id, created_at);

CREATE TABLE IF NOT EXISTS ats.interviews (
  id text PRIMARY KEY,
  application_id text NOT NULL REFERENCES ats.applications(id) ON DELETE CASCADE,
  organisation_id text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 45,
  mode text NOT NULL DEFAULT 'video',
  location text,
  provider text,
  interviewer_ids text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'scheduled',
  scorecard jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS interviews_app_idx ON ats.interviews (application_id);
CREATE INDEX IF NOT EXISTS interviews_schedule_idx ON ats.interviews (scheduled_at);

CREATE TABLE IF NOT EXISTS ats.offers (
  id text PRIMARY KEY,
  application_id text NOT NULL REFERENCES ats.applications(id) ON DELETE CASCADE,
  organisation_id text NOT NULL,
  salary integer,
  currency char(3),
  period text DEFAULT 'year',
  start_date date,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);
CREATE INDEX IF NOT EXISTS offers_app_idx ON ats.offers (application_id);

CREATE TABLE IF NOT EXISTS ats.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS ats.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS ats.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS ats.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
