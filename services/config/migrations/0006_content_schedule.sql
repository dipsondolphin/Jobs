ALTER TABLE config.content_posts ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;
CREATE TABLE IF NOT EXISTS config.content_post_versions (
  id text PRIMARY KEY,
  post_id text NOT NULL,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE config.content_posts ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
