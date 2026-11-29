ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS signed_by_name text;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS signature_hash text;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS signed_at timestamptz;
