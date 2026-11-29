ALTER TABLE billing.pricing_rules ADD COLUMN IF NOT EXISTS pricing_model text NOT NULL DEFAULT 'fixed';

CREATE TABLE IF NOT EXISTS billing.pricing_seasonality (
  id text PRIMARY KEY,
  country char(2) NOT NULL,
  category text,
  starts_at date NOT NULL,
  ends_at date NOT NULL,
  multiplier numeric(6,3) NOT NULL DEFAULT 1,
  priority integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
