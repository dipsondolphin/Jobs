CREATE TABLE IF NOT EXISTS career.event_checkins (
  event_id text NOT NULL,
  user_id text NOT NULL,
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
