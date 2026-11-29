ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS github_url text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS linkedin_url text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS website_url text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS work_authorisation text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS visa_sponsorship_required boolean NOT NULL DEFAULT false;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS relocation_preference text;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS preferred_locations text[] NOT NULL DEFAULT '{}';
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS preferred_industries text[] NOT NULL DEFAULT '{}';
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS languages jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS indexing_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE candidates.profiles ADD COLUMN IF NOT EXISTS confidential_mode boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS candidates.certifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  name text NOT NULL,
  issuer text,
  issued_year integer,
  expires_year integer,
  credential_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS certifications_user_idx ON candidates.certifications (user_id);

CREATE TABLE IF NOT EXISTS candidates.projects (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  url text,
  technologies text[] NOT NULL DEFAULT '{}',
  start_year integer,
  end_year integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS projects_user_idx ON candidates.projects (user_id);
