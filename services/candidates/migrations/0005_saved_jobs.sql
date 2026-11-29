CREATE TABLE IF NOT EXISTS candidates.saved_jobs (
  user_id text NOT NULL,
  job_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, job_id)
);
