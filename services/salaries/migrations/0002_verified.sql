ALTER TABLE salaries.submissions ADD COLUMN IF NOT EXISTS employer text;
ALTER TABLE salaries.submissions ADD COLUMN IF NOT EXISTS verified_by text;
ALTER TABLE salaries.submissions ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE salaries.submissions ADD COLUMN IF NOT EXISTS source_url text;

CREATE TABLE IF NOT EXISTS salaries.fx_rates (
  id text PRIMARY KEY,
  base char(3) NOT NULL,
  quote char(3) NOT NULL,
  rate numeric(18,8) NOT NULL,
  as_of date NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (base, quote, as_of)
);
