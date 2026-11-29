CREATE SCHEMA IF NOT EXISTS career;

CREATE TABLE IF NOT EXISTS career.passports (
  user_id text PRIMARY KEY,
  institution_id text,
  institution_name text,
  programme text,
  level text,
  expected_graduation date,
  readiness integer NOT NULL DEFAULT 0,
  share_token text UNIQUE,
  visibility text NOT NULL DEFAULT 'private',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS career.milestones (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  key text NOT NULL,
  label text NOT NULL,
  weight integer NOT NULL DEFAULT 10,
  status text NOT NULL DEFAULT 'pending',
  completed_at timestamptz,
  UNIQUE (user_id, key)
);
CREATE INDEX IF NOT EXISTS milestones_user_idx ON career.milestones (user_id);

CREATE TABLE IF NOT EXISTS career.career_plans (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  stage text NOT NULL,
  goals jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS career.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS career.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS career.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS career.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
