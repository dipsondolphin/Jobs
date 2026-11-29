CREATE SCHEMA IF NOT EXISTS universities;

CREATE TABLE IF NOT EXISTS universities.institutions (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  name_local text,
  aliases text[] NOT NULL DEFAULT '{}',
  country char(2) NOT NULL,
  region text,
  city text,
  type text NOT NULL DEFAULT 'university',
  accreditation_status text NOT NULL DEFAULT 'unverified',
  accreditation_body text,
  website text,
  logo_url text,
  description text,
  founded_year integer,
  verification_status text NOT NULL DEFAULT 'unverified',
  claimed_by text,
  source text NOT NULL DEFAULT 'manual_seed',
  source_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS institutions_country_idx ON universities.institutions (country, name);
CREATE INDEX IF NOT EXISTS institutions_name_idx ON universities.institutions (lower(name));

CREATE TABLE IF NOT EXISTS universities.programmes (
  id text PRIMARY KEY,
  institution_id text NOT NULL REFERENCES universities.institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  level text NOT NULL DEFAULT 'undergraduate',
  field text,
  duration_years integer
);
CREATE INDEX IF NOT EXISTS programmes_institution_idx ON universities.programmes (institution_id);

CREATE TABLE IF NOT EXISTS universities.cohorts (
  id text PRIMARY KEY,
  institution_id text NOT NULL REFERENCES universities.institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  graduation_year integer NOT NULL,
  invite_code text NOT NULL UNIQUE,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS universities.cohort_members (
  cohort_id text NOT NULL REFERENCES universities.cohorts(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_id, user_id)
);

CREATE TABLE IF NOT EXISTS universities.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS universities.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS universities.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS universities.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
