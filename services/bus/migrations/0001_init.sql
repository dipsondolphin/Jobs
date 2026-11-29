CREATE SCHEMA IF NOT EXISTS bus;

CREATE TABLE IF NOT EXISTS bus.events (
  id text PRIMARY KEY,
  type text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  producer text NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  tenant_id text,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS bus_events_type_idx ON bus.events (type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS bus_events_aggregate_idx ON bus.events (aggregate_type, aggregate_id);
CREATE INDEX IF NOT EXISTS bus_events_tenant_idx ON bus.events (tenant_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS bus.subscribers (
  name text PRIMARY KEY,
  url text NOT NULL,
  event_patterns text[] NOT NULL DEFAULT '{*}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bus.deliveries (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES bus.events(id) ON DELETE CASCADE,
  subscriber text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, subscriber)
);
CREATE INDEX IF NOT EXISTS bus_deliveries_pending_idx ON bus.deliveries (next_attempt_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS bus._migrations (
  name text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bus.audit_log (
  id text PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id text, actor_type text NOT NULL DEFAULT 'service', tenant_id text,
  action text NOT NULL, resource_type text NOT NULL, resource_id text,
  outcome text NOT NULL DEFAULT 'success', ip text, user_agent text, request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS bus.idempotency_keys (
  key text PRIMARY KEY, scope text NOT NULL, request_hash text NOT NULL,
  status_code integer, response jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours'
);
CREATE TABLE IF NOT EXISTS bus.consumed_events (
  event_id text PRIMARY KEY, type text NOT NULL, consumed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bus.outbox_events (
  id text PRIMARY KEY, type text NOT NULL, version integer NOT NULL DEFAULT 1,
  producer text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), tenant_id text,
  aggregate_type text NOT NULL, aggregate_id text NOT NULL, trace_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb, published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), last_error text
);
