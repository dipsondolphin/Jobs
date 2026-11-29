ALTER TABLE identity.sessions ADD COLUMN IF NOT EXISTS previous_refresh_hash text;
CREATE INDEX IF NOT EXISTS sessions_previous_hash_idx ON identity.sessions (previous_refresh_hash);

CREATE TABLE IF NOT EXISTS identity.mfa_recovery_codes (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mfa_recovery_user_idx ON identity.mfa_recovery_codes (user_id) WHERE used_at IS NULL;
