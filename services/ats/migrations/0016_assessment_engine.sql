CREATE TABLE IF NOT EXISTS ats.assessment_templates (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  title text NOT NULL,
  description text,
  duration_minutes integer NOT NULL DEFAULT 30,
  pass_score integer NOT NULL DEFAULT 60,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.assessment_attempts (
  id text PRIMARY KEY,
  template_id text NOT NULL,
  application_id text NOT NULL,
  candidate_id text NOT NULL,
  organisation_id text NOT NULL,
  status text NOT NULL DEFAULT 'invited',
  score integer,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
