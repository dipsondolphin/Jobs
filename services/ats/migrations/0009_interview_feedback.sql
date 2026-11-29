CREATE TABLE IF NOT EXISTS ats.interview_feedback (
  id text PRIMARY KEY,
  interview_id text NOT NULL,
  interviewer_id text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  strengths text,
  concerns text,
  recommendation text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (interview_id, interviewer_id)
);
