CREATE TABLE IF NOT EXISTS employers.review_disputes (
  id text PRIMARY KEY,
  review_id text NOT NULL,
  org_id text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS review_disputes_status_idx ON employers.review_disputes (status, created_at DESC);
