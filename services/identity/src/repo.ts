import { newId } from "@dexxa/kernel";
import type { Database, Tx } from "@dexxa/kernel";
import type { SessionRow, UserRow } from "./types.ts";

export async function findUserByEmail(db: Database, email: string): Promise<UserRow | null> {
  const rows = await db.query<UserRow>(
    "SELECT * FROM identity.users WHERE email_normalized = $1 AND deleted_at IS NULL LIMIT 1",
    [email],
  );
  return rows[0] ?? null;
}

export async function findUserById(db: Database, id: string): Promise<UserRow | null> {
  const rows = await db.query<UserRow>(
    "SELECT * FROM identity.users WHERE id = $1 AND deleted_at IS NULL LIMIT 1",
    [id],
  );
  return rows[0] ?? null;
}

export async function rolesFor(db: Database, userId: string): Promise<string[]> {
  const rows = await db.query<{ role: string }>(
    "SELECT role FROM identity.user_roles WHERE user_id = $1 ORDER BY role",
    [userId],
  );
  return rows.map((r) => r.role);
}

export async function insertUser(tx: Tx, input: {
  id: string; email: string; emailNormalized: string; passwordHash: string;
  fullName: string; kind: string; country: string; locale: string; tenantId: string | null;
}): Promise<void> {
  await tx.query(
    "INSERT INTO identity.users (id, email, email_normalized, password_hash, full_name, kind, country, locale, tenant_id) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [input.id, input.email, input.emailNormalized, input.passwordHash, input.fullName,
     input.kind, input.country, input.locale, input.tenantId],
  );
}

export async function insertTenant(tx: Tx, input: { id: string; name: string; slug: string; country: string }): Promise<void> {
  await tx.query(
    "INSERT INTO identity.tenants (id, name, slug, kind, country) VALUES ($1,$2,$3,'organisation',$4)",
    [input.id, input.name, input.slug, input.country],
  );
}

export async function grantRole(tx: Tx, userId: string, role: string, tenantId: string | null): Promise<void> {
  await tx.query(
    "INSERT INTO identity.user_roles (user_id, role, tenant_id) VALUES ($1,$2,$3) ON CONFLICT (user_id, role) DO NOTHING",
    [userId, role, tenantId],
  );
}

export async function createVerificationToken(
  db: Database, userId: string, purpose: string, tokenHash: string, ttlMinutes: number,
): Promise<void> {
  await db.query(
    "INSERT INTO identity.verification_tokens (id, user_id, purpose, token_hash, expires_at) " +
      "VALUES ($1,$2,$3,$4, now() + ($5 || ' minutes')::interval)",
    [newId("vt"), userId, purpose, tokenHash, String(ttlMinutes)],
  );
}

/** Single-use, expiring token consumption. Runs as one atomic UPDATE. */
export async function consumeVerificationToken(
  db: Database, purpose: string, tokenHash: string,
): Promise<{ userId: string } | null> {
  const rows = await db.query<{ user_id: string }>(
    "UPDATE identity.verification_tokens SET consumed_at = now() " +
      "WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now() " +
      "RETURNING user_id",
    [tokenHash, purpose],
  );
  const row = rows[0];
  return row ? { userId: row.user_id } : null;
}

export async function createSession(db: Database, s: {
  id: string; userId: string; refreshHash: string; userAgent?: string; ip?: string;
  mfaVerified: boolean; ttlSeconds: number;
}): Promise<void> {
  await db.query(
    "INSERT INTO identity.sessions (id, user_id, refresh_token_hash, user_agent, ip, mfa_verified, expires_at) " +
      "VALUES ($1,$2,$3,$4,$5,$6, now() + ($7 || ' seconds')::interval)",
    [s.id, s.userId, s.refreshHash, s.userAgent ?? null, s.ip ?? null, s.mfaVerified, String(s.ttlSeconds)],
  );
}

export async function findSessionByRefresh(db: Database, refreshHash: string): Promise<SessionRow | null> {
  const rows = await db.query<SessionRow>(
    "SELECT * FROM identity.sessions WHERE refresh_token_hash = $1 LIMIT 1",
    [refreshHash],
  );
  return rows[0] ?? null;
}

export async function rotateSession(db: Database, sessionId: string, refreshHash: string, ttlSeconds: number): Promise<void> {
  await db.query(
    "UPDATE identity.sessions SET previous_refresh_hash = refresh_token_hash, refresh_token_hash = $2, last_seen_at = now(), " +
      "expires_at = now() + ($3 || ' seconds')::interval WHERE id = $1 AND revoked_at IS NULL",
    [sessionId, refreshHash, String(ttlSeconds)],
  );
}

export async function revokeSession(db: Database, sessionId: string, reason: string): Promise<void> {
  await db.query(
    "UPDATE identity.sessions SET revoked_at = now(), revoked_reason = $2 WHERE id = $1 AND revoked_at IS NULL",
    [sessionId, reason],
  );
}

export async function revokeAllSessions(db: Database, userId: string, reason: string): Promise<void> {
  await db.query(
    "UPDATE identity.sessions SET revoked_at = now(), revoked_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL",
    [userId, reason],
  );
}

export async function recordLoginAttempt(
  db: Database, input: { email: string; ip?: string; success: boolean; reason?: string },
): Promise<void> {
  await db.query(
    "INSERT INTO identity.login_attempts (id, email_normalized, ip, success, reason) VALUES ($1,$2,$3,$4,$5)",
    [newId("la"), input.email, input.ip ?? null, input.success, input.reason ?? null],
  );
}

export async function bumpFailedLogin(db: Database, userId: string): Promise<number> {
  const rows = await db.query<{ failed_login_attempts: number }>(
    "UPDATE identity.users SET failed_login_attempts = failed_login_attempts + 1, " +
      "locked_until = CASE WHEN failed_login_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END, " +
      "updated_at = now() WHERE id = $1 RETURNING failed_login_attempts",
    [userId],
  );
  return rows[0]?.failed_login_attempts ?? 0;
}

export async function clearFailedLogin(db: Database, userId: string): Promise<void> {
  await db.query(
    "UPDATE identity.users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = now(), updated_at = now() WHERE id = $1",
    [userId],
  );
}

export async function markEmailVerified(db: Database, userId: string): Promise<void> {
  await db.query(
    "UPDATE identity.users SET email_verified_at = now(), status = 'active', updated_at = now() WHERE id = $1",
    [userId],
  );
}

export async function updatePassword(db: Database, userId: string, hash: string): Promise<void> {
  await db.query("UPDATE identity.users SET password_hash = $2, updated_at = now() WHERE id = $1", [userId, hash]);
}

export async function setOrganisation(db: Database, userId: string, organisationId: string, tenantId: string): Promise<void> {
  await db.query(
    "UPDATE identity.users SET organisation_id = $2, tenant_id = $3, updated_at = now() WHERE id = $1",
    [userId, organisationId, tenantId],
  );
}

export async function listSessions(db: Database, userId: string): Promise<Array<Record<string, unknown>>> {
  return db.query(
    "SELECT id, user_agent, ip, created_at, last_seen_at, expires_at FROM identity.sessions " +
      "WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_seen_at DESC LIMIT 50",
    [userId],
  );
}

export async function findSessionByPreviousRefresh(db: Database, refreshHash: string): Promise<SessionRow | null> {
  const rows = await db.query<SessionRow>(
    "SELECT * FROM identity.sessions WHERE previous_refresh_hash = $1 ORDER BY last_seen_at DESC LIMIT 1",
    [refreshHash],
  );
  return rows[0] ?? null;
}

export async function storeRecoveryCodes(db: Database, userId: string, hashes: string[]): Promise<void> {
  await db.query("DELETE FROM identity.mfa_recovery_codes WHERE user_id = $1 AND used_at IS NULL", [userId]);
  for (const hash of hashes) {
    await db.query(
      "INSERT INTO identity.mfa_recovery_codes (id, user_id, code_hash) VALUES ($1,$2,$3)",
      [newId("mrc"), userId, hash],
    );
  }
}

export async function consumeRecoveryCode(db: Database, userId: string, hash: string): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    "UPDATE identity.mfa_recovery_codes SET used_at = now() " +
      "WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING id",
    [userId, hash],
  );
  return rows.length > 0;
}

export async function customPermissionsFor(db: Database, userId: string): Promise<string[]> {
  const rows = await db.query<{ permission: string }>(
    "SELECT DISTINCT unnest(r.permissions) AS permission FROM identity.custom_roles r " +
      "JOIN identity.user_custom_roles ur ON ur.role_id = r.id WHERE ur.user_id = $1",
    [userId],
  );
  return rows.map((row) => row.permission);
}
