CREATE TABLE IF NOT EXISTS career.achievements (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  kind text NOT NULL DEFAULT 'achievement',
  title text NOT NULL,
  organisation text,
  description text,
  year integer,
  grade text,
  url text,
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS achievements_user_idx ON career.achievements (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS career.student_verifications (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  institution text NOT NULL,
  student_id text,
  email text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz
);
