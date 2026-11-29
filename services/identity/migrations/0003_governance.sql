CREATE TABLE IF NOT EXISTS identity.custom_roles (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text,
  permissions text[] NOT NULL DEFAULT '{}',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.user_custom_roles (
  user_id text NOT NULL,
  role_id text NOT NULL,
  assigned_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS identity.abac_policies (
  id text PRIMARY KEY,
  name text NOT NULL,
  effect text NOT NULL DEFAULT 'allow',
  subject_role text NOT NULL DEFAULT '*',
  action text NOT NULL,
  resource text NOT NULL,
  condition jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.access_reviews (
  id text PRIMARY KEY,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS identity.access_review_items (
  id text PRIMARY KEY,
  review_id text NOT NULL,
  user_id text NOT NULL,
  role text NOT NULL,
  decision text,
  decided_by text,
  decided_at timestamptz
);

CREATE TABLE IF NOT EXISTS identity.impersonation_sessions (
  id text PRIMARY KEY,
  actor_id text NOT NULL,
  target_id text NOT NULL,
  session_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
