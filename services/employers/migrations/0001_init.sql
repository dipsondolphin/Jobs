CREATE SCHEMA IF NOT EXISTS employers;

CREATE TABLE IF NOT EXISTS employers.organisations (
  id text PRIMARY KEY,
  tenant_id text,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  type text NOT NULL DEFAULT 'sme',
  industry text,
  size_band text,
  country char(2) NOT NULL DEFAULT 'NG',
  city text,
  website text,
  logo_url text,
  description text,
  mission text,
  culture text,
  benefits text[] NOT NULL DEFAULT '{}',
  verification_status text NOT NULL DEFAULT 'unverified',
  verified_at timestamptz,
  verified_method text,
  open_jobs integer NOT NULL DEFAULT 0,
  follower_count integer NOT NULL DEFAULT 0,
  rating_avg numeric(3,2),
  review_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS org_country_idx ON employers.organisations (country);
CREATE INDEX IF NOT EXISTS org_industry_idx ON employers.organisations (industry);
CREATE INDEX IF NOT EXISTS org_tenant_idx ON employers.organisations (tenant_id);
CREATE INDEX IF NOT EXISTS org_name_trgm_idx ON employers.organisations (lower(name));

CREATE TABLE IF NOT EXISTS employers.org_units (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES employers.organisations(id) ON DELETE CASCADE,
  parent_id text REFERENCES employers.org_units(id) ON DELETE SET NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'department',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employers.employer_verifications (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES employers.organisations(id) ON DELETE CASCADE,
  method text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  submitted_by text,
  reviewed_by text,
  reviewed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS employer_verifications_org_idx ON employers.employer_verifications (org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS employers.company_reviews (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES employers.organisations(id) ON DELETE CASCADE,
  author_id text,
  author_type text NOT NULL DEFAULT 'candidate',
  title text NOT NULL,
  body text NOT NULL,
  overall_rating smallint NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  work_life_balance smallint CHECK (work_life_balance BETWEEN 1 AND 5),
  compensation smallint CHECK (compensation BETWEEN 1 AND 5),
  management smallint CHECK (management BETWEEN 1 AND 5),
  career_growth smallint CHECK (career_growth BETWEEN 1 AND 5),
  pros text,
  cons text,
  employment_status text,
  moderation_status text NOT NULL DEFAULT 'pending',
  employer_response text,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX IF NOT EXISTS company_reviews_org_idx ON employers.company_reviews (org_id, published_at DESC);

CREATE TABLE IF NOT EXISTS employers.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE INDEX IF NOT EXISTS employers_outbox_pending_idx ON employers.outbox_events (available_at) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS employers.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS employers.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS employers.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
