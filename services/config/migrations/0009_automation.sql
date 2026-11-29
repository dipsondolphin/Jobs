CREATE TABLE IF NOT EXISTS config.automation_workflows (
  id text PRIMARY KEY,
  name text NOT NULL,
  trigger text NOT NULL,
  conditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS config.automation_runs (
  id text PRIMARY KEY,
  workflow_id text NOT NULL,
  trigger text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'simulated',
  created_at timestamptz NOT NULL DEFAULT now()
);
