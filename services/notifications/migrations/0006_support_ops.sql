ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS assigned_to text;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS assigned_at timestamptz;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS escalated boolean NOT NULL DEFAULT false;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS escalated_at timestamptz;
