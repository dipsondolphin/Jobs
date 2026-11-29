CREATE TABLE IF NOT EXISTS config.content_media (
  id text PRIMARY KEY,
  url text NOT NULL,
  name text,
  kind text NOT NULL DEFAULT 'image',
  created_at timestamptz NOT NULL DEFAULT now()
);
