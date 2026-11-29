export interface UserRow {
  id: string;
  email: string;
  email_normalized: string;
  password_hash: string;
  full_name: string;
  kind: string;
  country: string;
  locale: string;
  timezone: string;
  tenant_id: string | null;
  organisation_id: string | null;
  status: string;
  email_verified_at: Date | null;
  mfa_enabled: boolean;
  failed_login_attempts: number;
  locked_until: Date | null;
  last_login_at: Date | null;
  created_at: Date;
}

export interface SessionRow {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  user_agent: string | null;
  ip: string | null;
  mfa_verified: boolean;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}
