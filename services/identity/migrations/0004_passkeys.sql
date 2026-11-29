CREATE TABLE IF NOT EXISTS identity.passkey_credentials (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  credential_id text NOT NULL UNIQUE,
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text[] NOT NULL DEFAULT '{}',
  device_type text,
  backed_up boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS passkey_user_idx ON identity.passkey_credentials (user_id);

CREATE TABLE IF NOT EXISTS identity.webauthn_challenges (
  id text PRIMARY KEY,
  user_id text,
  challenge text NOT NULL,
  kind text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
