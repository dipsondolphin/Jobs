CREATE TABLE IF NOT EXISTS jobs.job_questions (
  id text PRIMARY KEY,
  job_id text NOT NULL,
  user_id text NOT NULL,
  question text NOT NULL,
  answer text,
  answered_by text,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_questions_job_idx ON jobs.job_questions (job_id, created_at DESC);
