ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS number text;
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS billing_name text;
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS billing_email text;
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS billing_address text;
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS tax_id text;
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS due_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_number_idx ON billing.invoices (number) WHERE number IS NOT NULL;

CREATE TABLE IF NOT EXISTS billing.payment_intents (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  invoice_id text,
  provider text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  reference text NOT NULL UNIQUE,
  checkout_url text,
  sandbox boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS payment_intents_org_idx ON billing.payment_intents (organisation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS billing.payment_events (
  id text PRIMARY KEY,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  payment_id text,
  event_type text NOT NULL,
  signature_verified boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS billing.ledger (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  entry_type text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  reference text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_ledger_org_idx ON billing.ledger (organisation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS billing.refunds (
  id text PRIMARY KEY,
  payment_id text NOT NULL,
  organisation_id text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'processed',
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.credit_notes (
  id text PRIMARY KEY,
  invoice_id text,
  organisation_id text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.payment_links (
  id text PRIMARY KEY,
  organisation_id text,
  token text NOT NULL UNIQUE,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'open',
  paid_payment_id text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.provider_health (
  provider text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0
);
