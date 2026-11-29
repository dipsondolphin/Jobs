ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS cover_image_url text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS history text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS leadership jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS photos jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS videos jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS testimonials jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS diversity text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS accessibility text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS sustainability text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS announcements jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS salary_info text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS interview_insights text;
ALTER TABLE employers.organisations ADD COLUMN IF NOT EXISTS premium boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS employers.org_profile_views (
  id text PRIMARY KEY,
  org_id text NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now()
);
