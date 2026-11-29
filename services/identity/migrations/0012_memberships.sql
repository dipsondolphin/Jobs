CREATE TABLE IF NOT EXISTS identity.organisation_memberships (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  organisation_id text NOT NULL,
  role text NOT NULL DEFAULT 'recruiter',
  invited_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, organisation_id)
);

CREATE TABLE IF NOT EXISTS identity.organisation_invitations (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'recruiter',
  token_hash text NOT NULL UNIQUE,
  invited_by text,
  status text NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
