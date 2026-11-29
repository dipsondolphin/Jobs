CREATE SCHEMA IF NOT EXISTS candidates;

CREATE TABLE IF NOT EXISTS candidates.profiles (
  user_id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  headline text,
  summary text,
  phone text,
  country char(2),
  city text,
  visibility text NOT NULL DEFAULT 'recruiters',
  open_to_work boolean NOT NULL DEFAULT true,
  remote_preference text NOT NULL DEFAULT 'flexible',
  salary_min integer,
  salary_max integer,
  currency char(3) DEFAULT 'NGN',
  salary_period text DEFAULT 'month',
  notice_period_days integer,
  available_from date,
  completeness integer NOT NULL DEFAULT 0,
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profiles_country_idx ON candidates.profiles (country);
CREATE INDEX IF NOT EXISTS profiles_slug_idx ON candidates.profiles (slug);

CREATE TABLE IF NOT EXISTS candidates.experiences (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  title text NOT NULL,
  company text NOT NULL,
  location text,
  start_date date NOT NULL,
  end_date date,
  is_current boolean NOT NULL DEFAULT false,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS experiences_user_idx ON candidates.experiences (user_id, start_date DESC);

CREATE TABLE IF NOT EXISTS candidates.educations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  institution text NOT NULL,
  institution_id text,
  qualification text NOT NULL,
  field_of_study text,
  start_year integer,
  end_year integer,
  grade text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS educations_user_idx ON candidates.educations (user_id);

CREATE TABLE IF NOT EXISTS candidates.skills (
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  skill text NOT NULL,
  level text NOT NULL DEFAULT 'intermediate',
  years integer,
  PRIMARY KEY (user_id, skill)
);
CREATE INDEX IF NOT EXISTS skills_skill_idx ON candidates.skills (lower(skill));

CREATE TABLE IF NOT EXISTS candidates.documents (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'resume',
  filename text NOT NULL,
  storage_key text NOT NULL,
  content_type text NOT NULL,
  size integer NOT NULL,
  checksum text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_user_idx ON candidates.documents (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS candidates.preferences (
  user_id text PRIMARY KEY REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS candidates.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS candidates.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS candidates.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS candidates.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
