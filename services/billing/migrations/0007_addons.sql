CREATE TABLE IF NOT EXISTS billing.addons (
  code text PRIMARY KEY,
  name text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'NGN',
  amount integer NOT NULL,
  interval text NOT NULL DEFAULT 'month',
  active boolean NOT NULL DEFAULT true
);
INSERT INTO billing.addons (code, name, currency, amount, interval) VALUES
  ('extra_seat', 'Extra seat', 'NGN', 5000, 'month'),
  ('analytics_plus', 'Analytics Plus', 'NGN', 20000, 'month'),
  ('featured_jobs', 'Featured jobs', 'NGN', 30000, 'month')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS billing.subscription_addons (
  subscription_id text NOT NULL,
  addon_code text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subscription_id, addon_code)
);

CREATE TABLE IF NOT EXISTS billing.bundles (
  code text PRIMARY KEY,
  name text NOT NULL,
  addon_codes text[] NOT NULL DEFAULT '{}',
  discount_percent integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
INSERT INTO billing.bundles (code, name, addon_codes, discount_percent) VALUES
  ('growth_plus', 'Growth Plus', ARRAY['extra_seat','analytics_plus'], 10)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE billing.subscriptions ADD COLUMN IF NOT EXISTS grandfathered boolean NOT NULL DEFAULT false;
