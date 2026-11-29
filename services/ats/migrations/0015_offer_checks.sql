ALTER TABLE ats.offer_templates ADD COLUMN IF NOT EXISTS country char(2);
CREATE TABLE IF NOT EXISTS ats.pre_employment_checks (
  id text PRIMARY KEY,
  offer_id text NOT NULL,
  organisation_id text NOT NULL,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  result text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
