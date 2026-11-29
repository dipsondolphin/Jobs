ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS sla_breached_at timestamptz;
CREATE TABLE IF NOT EXISTS notifications.support_routing_rules (
  id text PRIMARY KEY,
  category text,
  priority text,
  assign_to text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
