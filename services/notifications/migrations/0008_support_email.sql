ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'web';
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS from_email text;
CREATE TABLE IF NOT EXISTS notifications.support_escalation_policies (
  id text PRIMARY KEY,
  after_minutes integer NOT NULL,
  level integer NOT NULL DEFAULT 1,
  assign_to text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
