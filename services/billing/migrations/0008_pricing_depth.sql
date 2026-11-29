ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS segment text;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS industry text;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS volume_min integer;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS volume_max integer;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS stackable boolean NOT NULL DEFAULT false;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS min_amount integer;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS max_amount integer;
ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved';

CREATE TABLE IF NOT EXISTS billing.fx_rates (
  id text PRIMARY KEY,
  base char(3) NOT NULL,
  quote char(3) NOT NULL,
  rate numeric(18,8) NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  effective_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
