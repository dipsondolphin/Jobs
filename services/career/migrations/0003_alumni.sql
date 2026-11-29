ALTER TABLE career.passports ADD COLUMN IF NOT EXISTS graduated_at timestamptz;
ALTER TABLE career.passports ADD COLUMN IF NOT EXISTS alumni boolean NOT NULL DEFAULT false;
