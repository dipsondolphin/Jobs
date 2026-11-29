CREATE TABLE IF NOT EXISTS career.event_feedback (
  id text PRIMARY KEY,
  event_id text NOT NULL,
  user_id text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
ALTER TABLE career.events ADD COLUMN IF NOT EXISTS price integer NOT NULL DEFAULT 0;
ALTER TABLE career.events ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'NGN';
ALTER TABLE career.event_registrations ADD COLUMN IF NOT EXISTS ticket_code text;
