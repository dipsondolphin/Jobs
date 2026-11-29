ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE TABLE IF NOT EXISTS identity.terms_acceptances (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  terms_version text NOT NULL,
  ip text,
  user_agent text,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS terms_user_idx ON identity.terms_acceptances (user_id, accepted_at DESC);
