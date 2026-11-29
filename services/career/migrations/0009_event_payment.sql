ALTER TABLE career.event_registrations ADD COLUMN IF NOT EXISTS paid boolean NOT NULL DEFAULT false;
ALTER TABLE career.event_registrations ADD COLUMN IF NOT EXISTS payment_id text;
