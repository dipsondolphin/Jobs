CREATE TABLE IF NOT EXISTS career.events (
  id text PRIMARY KEY,
  organisation_id text,
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  type text NOT NULL DEFAULT 'job_fair',
  description text,
  location text,
  virtual_url text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  capacity integer,
  status text NOT NULL DEFAULT 'published',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS career.event_registrations (
  event_id text NOT NULL,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
