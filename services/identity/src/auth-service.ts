import {
  AppError, conflict, emitEvent, forbidden, notFound, permissionsForRoles,
  randomToken, sha256, signAccessToken, unauthorized, verifyPassword, hashPassword,
  verifyTotp, generateTotpSecret, otpauthUrl, newId, shortCode, slugify,
} from "@dexxa/kernel";
import type { Database } from "@dexxa/kernel";
import type { SigningKeys } from "./keys.ts";
const SCHEMA = "identity";
import * as repo from "./repo.ts";
import { encryptSecret, decryptSecret } from "./secrets.ts";
import type { UserRow } from "./types.ts";

export interface AuthContext {
  ip?: string;
  userAgent?: string;
  requestId?: string;
}

export interface AuthConfig {
  issuer: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
  keys: SigningKeys;
  devMode: boolean;
  internalSecret: string;
}

const ORG_KINDS = new Set(["employer", "recruiter", "university", "partner"]);

export function createAuthService(db: Database, cfg: AuthConfig) {
  async function claimsFor(user: UserRow, sessionId: string, mfaVerified: boolean) {
    const roles = await repo.rolesFor(db, user.id);
    const customPermissions = await repo.customPermissionsFor(db, user.id);
    return {
      sub: user.id,
      email: user.email,
      kind: user.kind,
      tenant_id: user.tenant_id,
      org_id: user.organisation_id,
      roles,
      perms: Array.from(new Set([...permissionsForRoles(roles), ...customPermissions])),
      mfa: mfaVerified || user.mfa_enabled,
      email_verified: Boolean(user.email_verified_at),
      sid: sessionId,
    };
  }

  async function issueSession(user: UserRow, ctx: AuthContext, mfaVerified: boolean) {
    const sessionId = newId("ses");
    const refreshToken = `rt_${randomToken(48)}`;
    await repo.createSession(db, {
      id: sessionId,
      userId: user.id,
      refreshHash: sha256(refreshToken),
      userAgent: ctx.userAgent,
      ip: ctx.ip,
      mfaVerified,
      ttlSeconds: cfg.refreshTtlSeconds,
    });
    const accessToken = await signAccessToken(
      { issuer: cfg.issuer, privateKeyPem: cfg.keys.privatePem, ttlSeconds: cfg.accessTtlSeconds, kid: cfg.keys.kid },
      await claimsFor(user, sessionId, mfaVerified),
    );
    return { accessToken, refreshToken, expiresIn: cfg.accessTtlSeconds, tokenType: "Bearer" as const };
  }

  return {
    async issueForUser(userId: string, ctx: AuthContext) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw notFound("User not found");
      return issueSession(user, ctx, true);
    },

    async issueScoped(userId: string, scopes: string[], ctx: AuthContext) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw notFound("User not found");
      const sessionId = newId("ses");
      await repo.createSession(db, {
        id: sessionId, userId: user.id, refreshHash: sha256("api_" + randomToken(24)),
        userAgent: ctx.userAgent ?? "api-key", ip: ctx.ip, mfaVerified: true, ttlSeconds: cfg.accessTtlSeconds,
      });
      const base = await claimsFor(user, sessionId, true);
      const allowed = new Set(scopes.map((scope) => scope.trim()).filter(Boolean));
      const perms = base.perms.filter((permission: string) => allowed.has(permission));
      const accessToken = await signAccessToken(
        { issuer: cfg.issuer, privateKeyPem: cfg.keys.privatePem, ttlSeconds: cfg.accessTtlSeconds, kid: cfg.keys.kid },
        { ...base, roles: [], perms, scopes: Array.from(allowed) },
      );
      return { accessToken, expiresIn: cfg.accessTtlSeconds, tokenType: "Bearer" as const, scopes: Array.from(allowed) };
    },

    async impersonate(actorId: string, targetId: string, ttlSeconds = 900) {
      const target = await repo.findUserById(db, targetId);
      if (!target) throw notFound("User not found");
      const sessionId = newId("ses");
      await repo.createSession(db, {
        id: sessionId, userId: target.id, refreshHash: sha256("imp_" + randomToken(24)),
        userAgent: "impersonation", ip: undefined, mfaVerified: true, ttlSeconds,
      });
      const base = await claimsFor(target, sessionId, true);
      const claims = { ...base, perms: base.perms.filter((permission: string) => permission.endsWith(".read")), act: actorId, impersonated: true, scope: "read_only" };
      const accessToken = await signAccessToken(
        { issuer: cfg.issuer, privateKeyPem: cfg.keys.privatePem, ttlSeconds, kid: cfg.keys.kid },
        claims,
      );
      return { accessToken, expiresIn: ttlSeconds, targetUserId: target.id, sessionId };
    },

    async register(input: {
      email: string; password: string; fullName: string; kind: string;
      country: string; locale: string; referralCode?: string;
    }, ctx: AuthContext) {
      const existing = await repo.findUserByEmail(db, input.email);
      if (existing) throw conflict("An account with this email already exists", "email_taken");

      const passwordHash = await hashPassword(input.password);
      const userId = newId("usr");
      const tenantId = ORG_KINDS.has(input.kind) ? newId("ten") : null;
      const verificationToken = `vt_${randomToken(32)}`;

      await db.transaction(async (tx) => {
        if (tenantId) {
          await repo.insertTenant(tx, {
            id: tenantId,
            name: `${input.fullName.trim()}'s organisation`,
            slug: `${slugify(input.fullName)}-${shortCode(5).toLowerCase()}`,
            country: input.country,
          });
        }
        await repo.insertUser(tx, {
          id: userId,
          email: input.email,
          emailNormalized: input.email,
          passwordHash,
          fullName: input.fullName.trim(),
          kind: input.kind,
          country: input.country,
          locale: input.locale,
          tenantId,
        });
        const role = input.kind === "employer" ? "employer_owner" : input.kind;
        await repo.grantRole(tx, userId, role, tenantId);
        await tx.query(
          "INSERT INTO identity.verification_tokens (id, user_id, purpose, token_hash, expires_at) " +
            "VALUES ($1,$2,$3,$4, now() + interval '24 hours')",
          [newId("vt"), userId, "email_verify", sha256(verificationToken)],
        );
        await emitEvent(tx, SCHEMA, "identity", {
          type: "user.registered",
          aggregateType: "user",
          aggregateId: userId,
          tenantId,
          traceId: ctx.requestId ?? null,
          payload: {
            userId,
            email: input.email,
            fullName: input.fullName,
            kind: input.kind,
            country: input.country,
            referralCode: input.referralCode ?? null,
            verifyUrl: `/verify-email?token=${verificationToken}`,
          },
        });
      });

      const user = (await repo.findUserById(db, userId))!;
      const tokens = await issueSession(user, ctx, false);
      return {
        user: publicUser(user, [input.kind === "employer" ? "employer_owner" : input.kind]),
        tokens,
        ...(cfg.devMode ? { verificationToken } : {}),
      };
    },

    async login(input: { email: string; password: string; totp?: string; recoveryCode?: string }, ctx: AuthContext) {
      const user = await repo.findUserByEmail(db, input.email);
      if (!user) {
        await repo.recordLoginAttempt(db, { email: input.email, ip: ctx.ip, success: false, reason: "unknown_user" });
        throw new AppError(401, "invalid_credentials", "Email or password is incorrect");
      }
      if (user.status === "suspended") throw forbidden("This account is suspended. Contact support.");
      if (user.locked_until && user.locked_until.getTime() > Date.now()) {
        throw new AppError(403, "account_locked", "Too many failed attempts. Try again in a few minutes.");
      }
      const valid = await verifyPassword(user.password_hash, input.password);
      if (!valid) {
        const attempts = await repo.bumpFailedLogin(db, user.id);
        await repo.recordLoginAttempt(db, { email: input.email, ip: ctx.ip, success: false, reason: "bad_password" });
        throw new AppError(
          401, "invalid_credentials",
          attempts >= 5 ? "Too many failed attempts. Your account is locked for 15 minutes." : "Email or password is incorrect",
        );
      }

      let mfaVerified = false;
      if (user.mfa_enabled) {
        const factors = await db.query<{ secret_encrypted: string }>(
          `SELECT secret_encrypted FROM identity.mfa_factors WHERE user_id = $1 AND disabled_at IS NULL LIMIT 1`,
          [user.id],
        );
        const factor = factors[0];
        if (!factor) throw new AppError(500, "mfa_misconfigured", "MFA is enabled but no factor is registered");
        if (input.totp) {
          if (!verifyTotp(decryptSecret(factor.secret_encrypted), input.totp)) {
            await repo.recordLoginAttempt(db, { email: input.email, ip: ctx.ip, success: false, reason: "bad_totp" });
            throw new AppError(401, "invalid_totp", "That code is incorrect or has expired");
          }
          mfaVerified = true;
        } else if (input.recoveryCode) {
          const normalized = input.recoveryCode.replace(/-/g, "").toUpperCase();
          const consumed = await repo.consumeRecoveryCode(db, user.id, sha256(normalized));
          if (!consumed) {
            await repo.recordLoginAttempt(db, { email: input.email, ip: ctx.ip, success: false, reason: "bad_recovery_code" });
            throw new AppError(401, "invalid_recovery_code", "That recovery code is invalid or already used");
          }
          mfaVerified = true;
        } else {
          throw new AppError(401, "mfa_required", "Enter the 6-digit code from your authenticator app");
        }
      }

      await repo.clearFailedLogin(db, user.id);
      await repo.recordLoginAttempt(db, { email: input.email, ip: ctx.ip, success: true });
      const roles = await repo.rolesFor(db, user.id);
      const tokens = await issueSession(user, ctx, mfaVerified);
      return { user: publicUser(user, roles), tokens };
    },

    async refresh(refreshToken: string, ctx: AuthContext) {
      const session = await repo.findSessionByRefresh(db, sha256(refreshToken));
      if (!session) {
        // A superseded token presented again means the family is compromised: revoke it.
        const reused = await repo.findSessionByPreviousRefresh(db, sha256(refreshToken));
        if (reused && !reused.revoked_at) await repo.revokeSession(db, reused.id, "refresh_reuse_detected");
        throw unauthorized("Session expired. Please sign in again.");
      }
      if (session.revoked_at) {
        // Token reuse after revocation — revoke the whole session family defensively.
        await repo.revokeAllSessions(db, session.user_id, "refresh_reuse_detected");
        throw unauthorized("Session revoked. Please sign in again.");
      }
      if (session.expires_at.getTime() < Date.now()) throw unauthorized("Session expired. Please sign in again.");
      const user = await repo.findUserById(db, session.user_id);
      if (!user || user.status !== "active") throw unauthorized("Account unavailable");

      const rotated = `rt_${randomToken(48)}`;
      await repo.rotateSession(db, session.id, sha256(rotated), cfg.refreshTtlSeconds);
      const accessToken = await signAccessToken(
        { issuer: cfg.issuer, privateKeyPem: cfg.keys.privatePem, ttlSeconds: cfg.accessTtlSeconds },
        await claimsFor(user, session.id, session.mfa_verified),
      );
      return { tokens: { accessToken, refreshToken: rotated, expiresIn: cfg.accessTtlSeconds, tokenType: "Bearer" as const } };
    },

    async logout(refreshToken: string | undefined, userId: string | undefined) {
      if (refreshToken) {
        const session = await repo.findSessionByRefresh(db, sha256(refreshToken));
        if (session) await repo.revokeSession(db, session.id, "user_logout");
      } else if (userId) {
        await repo.revokeAllSessions(db, userId, "logout_all");
      }
    },

    async me(userId: string) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw notFound("User not found");
      const roles = await repo.rolesFor(db, userId);
      return { user: publicUser(user, roles) };
    },

    async verifyEmail(token: string) {
      const consumed = await repo.consumeVerificationToken(db, "email_verify", sha256(token));
      if (!consumed) throw new AppError(400, "invalid_token", "This verification link is invalid or has expired");
      await repo.markEmailVerified(db, consumed.userId);
      return { verified: true };
    },

    async requestPasswordReset(email: string, ctx: AuthContext) {
      const user = await repo.findUserByEmail(db, email);
      if (!user) return { accepted: true };
      const token = `pr_${randomToken(32)}`;
      await repo.createVerificationToken(db, user.id, "password_reset", sha256(token), 30);
      await db.transaction(async (tx) => {
        await emitEvent(tx, SCHEMA, "identity", {
          type: "user.password_reset_requested",
          aggregateType: "user",
          aggregateId: user.id,
          tenantId: user.tenant_id,
          traceId: ctx.requestId ?? null,
          payload: {
            userId: user.id,
            email: user.email,
            fullName: user.full_name,
            resetUrl: `/reset-password?token=${token}`,
          },
        });
      });
      return { accepted: true, ...(cfg.devMode ? { resetToken: token } : {}) };
    },

    async resetPassword(token: string, newPassword: string) {
      const consumed = await repo.consumeVerificationToken(db, "password_reset", sha256(token));
      if (!consumed) throw new AppError(400, "invalid_token", "This reset link is invalid or has expired");
      await repo.updatePassword(db, consumed.userId, await hashPassword(newPassword));
      await repo.revokeAllSessions(db, consumed.userId, "password_reset");
      return { reset: true };
    },

    async setupMfa(userId: string) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw notFound("User not found");
      const secret = generateTotpSecret();
      await db.query(
        `INSERT INTO identity.mfa_factors (id, user_id, type, secret_encrypted) VALUES ($1,$2,'totp',$3)`,
        [newId("mfa"), userId, encryptSecret(secret)],
      );
      const codes = recoveryCodes();
      await repo.storeRecoveryCodes(db, userId, codes.map((code) => sha256(code.replace(/-/g, "").toUpperCase())));
      return { secret, otpauthUrl: otpauthUrl(secret, user.email), recoveryCodes: codes };
    },

    async enableMfa(userId: string, code: string) {
      const rows = await db.query<{ id: string; secret_encrypted: string }>(
        `SELECT id, secret_encrypted FROM identity.mfa_factors
         WHERE user_id = $1 AND verified_at IS NULL AND disabled_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [userId],
      );
      const factor = rows[0];
      if (!factor) throw new AppError(400, "no_pending_factor", "Start MFA setup first");
      if (!verifyTotp(decryptSecret(factor.secret_encrypted), code)) {
        throw new AppError(400, "invalid_totp", "That code is incorrect or has expired");
      }
      await db.query(`UPDATE identity.mfa_factors SET verified_at = now() WHERE id = $1`, [factor.id]);
      await db.query(`UPDATE identity.users SET mfa_enabled = true, updated_at = now() WHERE id = $1`, [userId]);
      return { enabled: true };
    },

    async disableMfa(userId: string, password: string, code: string) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw notFound("User not found");
      if (!(await verifyPassword(user.password_hash, password))) throw unauthorized("Password is incorrect");
      const rows = await db.query<{ secret_encrypted: string }>(
        `SELECT secret_encrypted FROM identity.mfa_factors WHERE user_id = $1 AND disabled_at IS NULL LIMIT 1`,
        [userId],
      );
      const factor = rows[0];
      if (!factor) throw new AppError(400, "mfa_not_enabled", "MFA is not enabled");
      if (!verifyTotp(decryptSecret(factor.secret_encrypted), code)) {
        throw new AppError(400, "invalid_totp", "That code is incorrect or has expired");
      }
      await db.query(`UPDATE identity.mfa_factors SET disabled_at = now() WHERE user_id = $1`, [userId]);
      await db.query(`UPDATE identity.users SET mfa_enabled = false, updated_at = now() WHERE id = $1`, [userId]);
      return { enabled: false };
    },

    async internalVerificationToken(userId: string, purpose: string, secret: string) {
      if (secret !== cfg.internalSecret) throw forbidden("Invalid internal credential");
      const user = await repo.findUserById(db, userId);
      if (!user) throw notFound("User not found");
      const token = `${purpose === "password_reset" ? "pr" : "vt"}_${randomToken(32)}`;
      await repo.createVerificationToken(
        db, userId, purpose, sha256(token), purpose === "password_reset" ? 30 : 60 * 24,
      );
      return { token, email: user.email, fullName: user.full_name };
    },
  };
}

function publicUser(user: UserRow, roles: string[]) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    kind: user.kind,
    country: user.country,
    locale: user.locale,
    tenantId: user.tenant_id,
    organisationId: user.organisation_id,
    emailVerified: Boolean(user.email_verified_at),
    mfaEnabled: user.mfa_enabled,
    status: user.status,
    roles,
    permissions: permissionsForRoles(roles),
    createdAt: user.created_at.toISOString(),
  };
}

function recoveryCodes(): string[] {
  return Array.from({ length: 8 }, () => shortCode(10).match(/.{1,5}/g)!.join("-"));
}
