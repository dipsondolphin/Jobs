ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS locations jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS legal_entities jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS cost_centres jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS suspended_at timestamptz;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS suspended_reason text;
