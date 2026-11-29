ALTER TABLE referrals.referrals ADD COLUMN IF NOT EXISTS programme text NOT NULL DEFAULT 'standard';
ALTER TABLE referrals.referrals ADD COLUMN IF NOT EXISTS job_id text;
ALTER TABLE referrals.referrals ADD COLUMN IF NOT EXISTS campaign_id text;
ALTER TABLE referrals.referrals ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE referrals.referrals ADD COLUMN IF NOT EXISTS ip text;

CREATE TABLE IF NOT EXISTS referrals.campaigns (
  id text PRIMARY KEY,
  name text NOT NULL,
  programme text NOT NULL DEFAULT 'standard',
  code_prefix text,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS referrals.redemption_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  points integer NOT NULL CHECK (points > 0),
  status text NOT NULL DEFAULT 'pending',
  note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS redemption_user_idx ON referrals.redemption_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS redemption_pending_idx ON referrals.redemption_requests (status) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS referrals.preferences (
  user_id text PRIMARY KEY,
  invitations_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
