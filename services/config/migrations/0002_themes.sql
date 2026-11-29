CREATE TABLE IF NOT EXISTS config.themes (
  id text PRIMARY KEY,
  name text NOT NULL,
  scope text NOT NULL DEFAULT 'global',
  scope_value text NOT NULL DEFAULT '',
  tokens jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS themes_scope_idx ON config.themes (scope, scope_value);

CREATE TABLE IF NOT EXISTS config.theme_versions (
  id text PRIMARY KEY,
  theme_id text NOT NULL,
  version integer NOT NULL,
  tokens jsonb NOT NULL,
  changed_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
