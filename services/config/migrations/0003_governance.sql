CREATE TABLE IF NOT EXISTS config.scheduled_settings (
  id text PRIMARY KEY,
  key text NOT NULL,
  scope text NOT NULL,
  scope_value text NOT NULL DEFAULT '',
  value jsonb NOT NULL,
  effective_from timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_by text,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_settings_due_idx ON config.scheduled_settings (effective_from) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS config.setting_approvals (
  id text PRIMARY KEY,
  key text NOT NULL,
  scope text NOT NULL,
  scope_value text NOT NULL DEFAULT '',
  value jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_by text,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS setting_approvals_pending_idx ON config.setting_approvals (status) WHERE status = 'pending';
