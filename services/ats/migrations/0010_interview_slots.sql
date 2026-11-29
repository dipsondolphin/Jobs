CREATE TABLE IF NOT EXISTS ats.interview_slots (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  interviewer_id text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  booked_interview_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
