CREATE SCHEMA IF NOT EXISTS billing;

CREATE TABLE IF NOT EXISTS billing.pricing_rules (
  id text PRIMARY KEY,
  country char(2) NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  currency char(3) NOT NULL,
  amount integer NOT NULL,
  unit text NOT NULL DEFAULT 'job',
  tax_rate numeric(5,4) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  effective_from date NOT NULL DEFAULT current_date,
  effective_to date,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (country, code, version)
);

CREATE TABLE IF NOT EXISTS billing.promotions (
  code text PRIMARY KEY,
  discount_percent numeric(5,2) NOT NULL,
  description text,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz
);

CREATE TABLE IF NOT EXISTS billing.quotes (
  id text PRIMARY KEY,
  organisation_id text,
  country char(2) NOT NULL,
  currency char(3) NOT NULL,
  line_items jsonb NOT NULL,
  subtotal integer NOT NULL,
  discount integer NOT NULL DEFAULT 0,
  tax integer NOT NULL DEFAULT 0,
  total integer NOT NULL,
  pricing_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.subscriptions (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  plan_code text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  currency char(3) NOT NULL,
  amount integer NOT NULL,
  interval text NOT NULL DEFAULT 'month',
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.invoices (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  subscription_id text,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'open',
  provider text NOT NULL DEFAULT 'mock',
  provider_reference text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
CREATE TABLE IF NOT EXISTS billing.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS billing.audit_log (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id text,
  actor_type text NOT NULL DEFAULT 'user', tenant_id text, action text NOT NULL,
  resource_type text NOT NULL, resource_id text, outcome text NOT NULL DEFAULT 'success',
  ip text, user_agent text, request_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS billing.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
