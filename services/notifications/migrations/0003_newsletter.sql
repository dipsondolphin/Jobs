CREATE TABLE IF NOT EXISTS notifications.newsletter_subscriptions (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  locale text NOT NULL DEFAULT 'en',
  source text,
  status text NOT NULL DEFAULT 'subscribed',
  created_at timestamptz NOT NULL DEFAULT now()
);
