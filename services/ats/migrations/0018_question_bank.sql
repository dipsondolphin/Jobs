CREATE TABLE IF NOT EXISTS ats.question_bank (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  category text,
  prompt text NOT NULL,
  type text NOT NULL DEFAULT 'single',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  answer jsonb NOT NULL,
  points integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ats.assessment_templates ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE ats.assessment_templates ADD COLUMN IF NOT EXISTS shuffle boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS ats.assessment_template_versions (
  id text PRIMARY KEY,
  template_id text NOT NULL,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
