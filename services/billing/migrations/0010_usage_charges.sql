CREATE TABLE IF NOT EXISTS billing.usage_charges (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  description text NOT NULL,
  amount integer NOT NULL,
  currency char(3) NOT NULL DEFAULT 'NGN',
  source text NOT NULL,
  invoiced boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
