CREATE TABLE IF NOT EXISTS candidates.cv_documents (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES candidates.profiles(user_id) ON DELETE CASCADE,
  name text NOT NULL,
  template text NOT NULL DEFAULT 'classic',
  font text NOT NULL DEFAULT 'helvetica',
  accent text NOT NULL DEFAULT '#6d28d9',
  margin integer NOT NULL DEFAULT 50,
  section_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 1,
  verified boolean NOT NULL DEFAULT false,
  retention_days integer NOT NULL DEFAULT 365,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cv_documents_user_idx ON candidates.cv_documents (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS candidates.cv_versions (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES candidates.cv_documents(id) ON DELETE CASCADE,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS candidates.cv_shares (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES candidates.cv_documents(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  password_hash text,
  expires_at timestamptz,
  max_downloads integer,
  downloads integer NOT NULL DEFAULT 0,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS candidates.cv_share_access (
  id text PRIMARY KEY,
  share_id text NOT NULL REFERENCES candidates.cv_shares(id) ON DELETE CASCADE,
  ip text,
  user_agent text,
  outcome text NOT NULL DEFAULT 'granted',
  created_at timestamptz NOT NULL DEFAULT now()
);
