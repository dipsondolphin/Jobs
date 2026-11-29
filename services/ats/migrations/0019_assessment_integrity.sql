CREATE TABLE IF NOT EXISTS ats.assessment_integrity_events (
  id text PRIMARY KEY,
  attempt_id text NOT NULL,
  type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ats.assessment_appeals (
  id text PRIMARY KEY,
  attempt_id text NOT NULL,
  candidate_id text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
