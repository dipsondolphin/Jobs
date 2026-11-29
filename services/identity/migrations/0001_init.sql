CREATE SCHEMA IF NOT EXISTS identity;

CREATE TABLE IF NOT EXISTS identity.tenants (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'organisation',
  country char(2) NOT NULL DEFAULT 'NG',
  plan text NOT NULL DEFAULT 'free',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity.users (
  id text PRIMARY KEY,
  email text NOT NULL,
  email_normalized text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  kind text NOT NULL DEFAULT 'candidate',
  country char(2) NOT NULL DEFAULT 'NG',
  locale text NOT NULL DEFAULT 'en',
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  tenant_id text REFERENCES identity.tenants(id) ON DELETE SET NULL,
  organisation_id text,
  status text NOT NULL DEFAULT 'active',
  email_verified_at timestamptz,
  mfa_enabled boolean NOT NULL DEFAULT false,
  failed_login_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS users_tenant_idx ON identity.users (tenant_id);
CREATE INDEX IF NOT EXISTS users_kind_idx ON identity.users (kind);

CREATE TABLE IF NOT EXISTS identity.user_roles (
  user_id text NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  role text NOT NULL,
  tenant_id text,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by text,
  PRIMARY KEY (user_id, role)
);
CREATE INDEX IF NOT EXISTS user_roles_tenant_idx ON identity.user_roles (tenant_id);

CREATE TABLE IF NOT EXISTS identity.sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  user_agent text,
  ip text,
  mfa_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_reason text
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON identity.sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON identity.sessions (expires_at);

CREATE TABLE IF NOT EXISTS identity.mfa_factors (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'totp',
  secret_encrypted text NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS mfa_active_idx ON identity.mfa_factors (user_id) WHERE disabled_at IS NULL;

CREATE TABLE IF NOT EXISTS identity.verification_tokens (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  purpose text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_purpose_idx ON identity.verification_tokens (user_id, purpose);

CREATE TABLE IF NOT EXISTS identity.login_attempts (
  id text PRIMARY KEY,
  email_normalized text NOT NULL,
  ip text,
  success boolean NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_email_idx ON identity.login_attempts (email_normalized, created_at DESC);

CREATE TABLE IF NOT EXISTS identity.api_keys (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES identity.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{}',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS identity.outbox_events (
  id text PRIMARY KEY,
  type text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  producer text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  tenant_id text,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  last_error text
);
CREATE INDEX IF NOT EXISTS identity_outbox_pending_idx ON identity.outbox_events (available_at) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS identity.idempotency_keys (
  key text PRIMARY KEY,
  scope text NOT NULL,
  request_hash text NOT NULL,
  status_code integer,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);

CREATE TABLE IF NOT EXISTS identity.audit_log (
  id text PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_type text NOT NULL DEFAULT 'user',
  tenant_id text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  outcome text NOT NULL DEFAULT 'success',
  ip text,
  user_agent text,
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS identity_audit_time_idx ON identity.audit_log (occurred_at DESC);
