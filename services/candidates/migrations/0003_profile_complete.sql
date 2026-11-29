ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS cover_url text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS photo_visibility text NOT NULL DEFAULT 'recruiters';
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS interests text[] NOT NULL DEFAULT '{}';
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS preferred_employers text[] NOT NULL DEFAULT '{}';
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS preferred_hours text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'unverified';
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE TABLE IF NOT EXISTS candidates.profile_sections (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  subtitle text,
  year integer,
  url text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profile_sections_user_idx ON candidates.profile_sections (user_id, kind);

CREATE TABLE IF NOT EXISTS candidates.endorsements (
  user_id text NOT NULL,
  skill text NOT NULL,
  endorser_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, skill, endorser_id)
);

CREATE TABLE IF NOT EXISTS candidates.blocked_organisations (
  user_id text NOT NULL,
  organisation_id text NOT NULL,
  name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, organisation_id)
);

CREATE TABLE IF NOT EXISTS candidates.profile_versions (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profile_versions_user_idx ON candidates.profile_versions (user_id, version DESC);

CREATE TABLE IF NOT EXISTS candidates.profile_variants (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  name text NOT NULL,
  headline text,
  summary text,
  visibility text NOT NULL DEFAULT 'recruiters',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
