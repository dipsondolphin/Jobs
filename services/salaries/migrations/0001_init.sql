CREATE SCHEMA IF NOT EXISTS salaries;

CREATE TABLE IF NOT EXISTS salaries.submissions (
  id text PRIMARY KEY,
  user_id text,
  source text NOT NULL DEFAULT 'candidate',
  job_title text NOT NULL,
  normalized_title text NOT NULL,
  industry text,
  country char(2) NOT NULL,
  city text,
  currency char(3) NOT NULL,
  amount integer NOT NULL CHECK (amount > 0 AND amount < 1000000000),
  period text NOT NULL DEFAULT 'year',
  experience_level text,
  employment_type text,
  company_size text,
  verified boolean NOT NULL DEFAULT false,
  anonymous boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS submissions_title_idx ON salaries.submissions (normalized_title);
CREATE INDEX IF NOT EXISTS submissions_geo_idx ON salaries.submissions (country, normalized_title);
CREATE INDEX IF NOT EXISTS submissions_created_idx ON salaries.submissions (created_at DESC);

CREATE TABLE IF NOT EXISTS salaries.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS salaries.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS salaries.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS salaries.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
