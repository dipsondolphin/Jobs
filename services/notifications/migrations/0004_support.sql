CREATE TABLE IF NOT EXISTS notifications.support_tickets (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS notifications.support_messages (
  id text PRIMARY KEY,
  ticket_id text NOT NULL,
  author_id text,
  author_role text NOT NULL DEFAULT 'customer',
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
