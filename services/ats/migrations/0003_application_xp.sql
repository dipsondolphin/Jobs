CREATE TABLE IF NOT EXISTS ats.application_drafts (
  candidate_id text NOT NULL,
  job_id text NOT NULL,
  step integer NOT NULL DEFAULT 1,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (candidate_id, job_id)
);

CREATE TABLE IF NOT EXISTS ats.application_attachments (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  document_id text NOT NULL,
  label text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.feedback_requests (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  candidate_id text NOT NULL,
  message text,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ats.interviews ADD COLUMN IF NOT EXISTS candidate_response text NOT NULL DEFAULT 'pending';
ALTER TABLE ats.interviews ADD COLUMN IF NOT EXISTS proposed_at timestamptz;
