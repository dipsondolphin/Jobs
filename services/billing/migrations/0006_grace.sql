ALTER TABLE billing.subscriptions ADD COLUMN IF NOT EXISTS grace_ends_at timestamptz;
