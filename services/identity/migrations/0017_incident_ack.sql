ALTER TABLE identity.security_incidents ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;
ALTER TABLE identity.security_incidents ADD COLUMN IF NOT EXISTS acknowledged_by text;
