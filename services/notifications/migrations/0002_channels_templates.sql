ALTER TABLE notifications.notifications ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general';
ALTER TABLE notifications.notifications ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
ALTER TABLE notifications.notifications ADD COLUMN IF NOT EXISTS dedupe_key text;
ALTER TABLE notifications.notifications ADD COLUMN IF NOT EXISTS scheduled_for timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_idx ON notifications.notifications (dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS notifications_scheduled_idx ON notifications.notifications (scheduled_for) WHERE read_at IS NULL;

ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS sms boolean NOT NULL DEFAULT false;
ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS push boolean NOT NULL DEFAULT false;
ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS whatsapp boolean NOT NULL DEFAULT false;
ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS marketing_consent boolean NOT NULL DEFAULT false;
ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS quiet_hours_start text NOT NULL DEFAULT '22:00';
ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS quiet_hours_end text NOT NULL DEFAULT '07:00';
ALTER TABLE notifications.preferences ADD COLUMN IF NOT EXISTS last_digest_at timestamptz;

CREATE TABLE IF NOT EXISTS notifications.templates (
  id text PRIMARY KEY,
  key text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  locale text NOT NULL DEFAULT 'en',
  subject text NOT NULL,
  body text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, channel, locale)
);

CREATE TABLE IF NOT EXISTS notifications.template_versions (
  id text PRIMARY KEY,
  template_id text NOT NULL,
  version integer NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  changed_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications.deliveries (
  id text PRIMARY KEY,
  notification_id text NOT NULL,
  user_id text NOT NULL,
  channel text NOT NULL,
  provider text NOT NULL,
  destination text,
  status text NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  provider_ref text,
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deliveries_queue_idx ON notifications.deliveries (scheduled_for) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS deliveries_user_idx ON notifications.deliveries (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications.suppressions (
  id text PRIMARY KEY,
  address text NOT NULL UNIQUE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications.channel_health (
  channel text PRIMARY KEY,
  provider text NOT NULL,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0
);
