CREATE SCHEMA IF NOT EXISTS search;

CREATE TABLE IF NOT EXISTS search.job_documents (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  company_name text NOT NULL,
  company_verified boolean NOT NULL DEFAULT false,
  skills text[] NOT NULL DEFAULT '{}',
  employment_type text,
  arrangement text,
  experience_level text,
  industry text,
  country char(2),
  city text,
  is_remote boolean NOT NULL DEFAULT false,
  salary_min integer,
  salary_max integer,
  currency char(3),
  salary_period text,
  is_graduate_friendly boolean NOT NULL DEFAULT false,
  visa_sponsorship boolean NOT NULL DEFAULT false,
  posted_at timestamptz,
  closes_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'search' AND table_name = 'job_documents' AND column_name = 'search_vector'
  ) THEN
    ALTER TABLE search.job_documents ADD COLUMN search_vector tsvector;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS job_documents_fts_idx ON search.job_documents USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS job_documents_country_idx ON search.job_documents (country, posted_at DESC);
CREATE INDEX IF NOT EXISTS job_documents_posted_idx ON search.job_documents (posted_at DESC);
CREATE INDEX IF NOT EXISTS job_documents_title_idx ON search.job_documents (lower(title));

CREATE TABLE IF NOT EXISTS search.popular_queries (
  query text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 0,
  last_seen timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS search.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS search.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS search.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS search.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
