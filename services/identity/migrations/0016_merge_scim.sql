ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS merged_into text;
ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS phone text;
