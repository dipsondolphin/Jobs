ALTER TABLE billing.payment_intents ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT 'card';
ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS next_retry_at timestamptz;

CREATE TABLE IF NOT EXISTS billing.billing_profiles (
  organisation_id text PRIMARY KEY,
  legal_name text,
  email text,
  address text,
  tax_id text,
  country char(2),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing.disputes (
  id text PRIMARY KEY,
  payment_id text,
  organisation_id text,
  provider text NOT NULL,
  provider_dispute_id text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_dispute_id)
);

CREATE TABLE IF NOT EXISTS billing.payouts (
  id text PRIMARY KEY,
  beneficiary text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  note text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS billing.approval_requests (
  id text PRIMARY KEY,
  kind text NOT NULL,
  subject_id text NOT NULL,
  amount integer,
  currency char(3),
  status text NOT NULL DEFAULT 'pending',
  requested_by text,
  decided_by text,
  decided_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS approval_pending_idx ON billing.approval_requests (status) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS billing.dunning_events (
  id text PRIMARY KEY,
  invoice_id text NOT NULL,
  attempt integer NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  next_retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
