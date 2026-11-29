ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS bonus numeric;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS equity text;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS allowances jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'pending';
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS approved_by text;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE ats.offers ADD COLUMN IF NOT EXISTS negotiation jsonb NOT NULL DEFAULT '[]'::jsonb;
