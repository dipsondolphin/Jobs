ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS first_response_at timestamptz;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS first_response_due timestamptz;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS resolve_due timestamptz;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
ALTER TABLE notifications.support_tickets ADD COLUMN IF NOT EXISTS satisfaction integer;

CREATE TABLE IF NOT EXISTS notifications.support_canned (
  id text PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  category text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications.support_articles (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  body text NOT NULL,
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
