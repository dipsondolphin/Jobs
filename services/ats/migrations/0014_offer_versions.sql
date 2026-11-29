CREATE TABLE IF NOT EXISTS ats.offer_versions (
  id text PRIMARY KEY,
  offer_id text NOT NULL,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
