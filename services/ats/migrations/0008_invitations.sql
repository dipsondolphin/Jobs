CREATE TABLE IF NOT EXISTS ats.recruiter_invitations (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  candidate_id text NOT NULL,
  job_id text,
  job_title text NOT NULL,
  message text,
  status text NOT NULL DEFAULT 'pending',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);
CREATE INDEX IF NOT EXISTS invitations_candidate_idx ON ats.recruiter_invitations (candidate_id, created_at DESC);
