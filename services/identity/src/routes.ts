import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { LoginInput, RegisterInput } from "@dexxa/contracts";
import { audit, clientIp, parse, badRequest, requirePermission, forbidden } from "@dexxa/kernel";
import type { Database } from "@dexxa/kernel";
import { authHelpers } from "@dexxa/kernel";
import type { createAuthService } from "./auth-service.ts";
import * as repo from "./repo.ts";
import type { SigningKeys } from "./keys.ts";

const RefreshInput = z.object({ refreshToken: z.string().min(10).max(500) });
const LogoutInput = z.object({ refreshToken: z.string().min(10).max(500).optional() });
const VerifyInput = z.object({ token: z.string().min(10).max(500) });
const ForgotInput = z.object({ email: z.string().email().max(254) });
const ResetInput = z.object({ token: z.string().min(10).max(500), password: z.string().min(10).max(200) });
const MfaEnableInput = z.object({ code: z.string().regex(/^\d{6}$/) });
const MfaDisableInput = z.object({ password: z.string().min(1).max(200), code: z.string().regex(/^\d{6}$/) });
const InternalTokenInput = z.object({ userId: z.string().min(3), purpose: z.enum(["email_verify", "password_reset"]) });

export interface RouteDeps {
  auth: ReturnType<typeof createAuthService>;
  db: Database;
  keys: SigningKeys;
  verifier: Parameters<typeof authHelpers>[0];
  internalSecret: string;
}

export async function registerRoutes(app: FastifyInstance, deps: RouteDeps): Promise<void> {
  const helpers = authHelpers(deps.verifier);
  const { auth, db } = deps;

  app.get("/.well-known/jwks.json", {
    schema: { tags: ["system"], summary: "JSON Web Key Set used to verify access tokens" },
    handler: async () => ({ keys: [deps.keys.jwk] }),
  });

  app.post("/v1/auth/register", {
    schema: { tags: ["auth"], summary: "Create an account", security: [] },
    config: { rateLimit: { max: Number(process.env.REGISTER_RATE_LIMIT_MAX ?? 20), timeWindow: "1 minute" } },
    handler: async (req, reply) => {
      const input = parse(RegisterInput, req.body);
      const result = await auth.register(input, {
        ip: clientIp(req.headers as any, req.ip),
        userAgent: req.headers["user-agent"],
        requestId: req.id,
      });
      await audit(db, "identity", {
        actorId: result.user.id,
        tenantId: result.user.tenantId,
        action: "user.register",
        resourceType: "user",
        resourceId: result.user.id,
        ip: clientIp(req.headers as any, req.ip),
        requestId: req.id,
      });
      reply.code(201);
      return result;
    },
  });

  app.post("/v1/auth/login", {
    schema: { tags: ["auth"], summary: "Exchange credentials for tokens", security: [] },
    config: { rateLimit: { max: Number(process.env.LOGIN_RATE_LIMIT_MAX ?? 10), timeWindow: "1 minute" } },
    handler: async (req) => {
      const input = parse(LoginInput, req.body);
      return auth.login(input, {
        ip: clientIp(req.headers as any, req.ip),
        userAgent: req.headers["user-agent"],
        requestId: req.id,
      });
    },
  });

  app.post("/v1/auth/refresh", {
    schema: { tags: ["auth"], summary: "Rotate a refresh token", security: [] },
    handler: async (req) => {
      const input = parse(RefreshInput, req.body);
      const result = await auth.refresh(input.refreshToken, {
        ip: clientIp(req.headers as any, req.ip),
        userAgent: req.headers["user-agent"],
        requestId: req.id,
      });
      return result;
    },
  });

  app.post("/v1/auth/logout", {
    schema: { tags: ["auth"], summary: "Revoke the current session" },
    handler: async (req) => {
      const input = parse(LogoutInput, req.body ?? {});
      const principal = await helpers.optional(req);
      await auth.logout(input.refreshToken, principal?.userId);
      return { ok: true };
    },
  });

  app.get("/v1/auth/me", {
    schema: { tags: ["auth"], summary: "Current session identity" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return auth.me(principal.userId);
    },
  });

  app.post("/v1/auth/verify-email", {
    schema: { tags: ["auth"], summary: "Verify an email address", security: [] },
    handler: async (req) => {
      const input = parse(VerifyInput, req.body);
      return auth.verifyEmail(input.token);
    },
  });

  app.post("/v1/auth/password/forgot", {
    schema: { tags: ["auth"], summary: "Request a password reset", security: [] },
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
    handler: async (req) => {
      const input = parse(ForgotInput, req.body);
      return auth.requestPasswordReset(input.email.toLowerCase(), { ip: clientIp(req.headers as any, req.ip), requestId: req.id });
    },
  });

  app.post("/v1/auth/password/reset", {
    schema: { tags: ["auth"], summary: "Complete a password reset", security: [] },
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
    handler: async (req) => {
      const input = parse(ResetInput, req.body);
      const result = await auth.resetPassword(input.token, input.password);
      await audit(db, "identity", { action: "user.password_reset", resourceType: "user", requestId: req.id });
      return result;
    },
  });

  app.post("/v1/auth/mfa/setup", {
    schema: { tags: ["mfa"], summary: "Begin TOTP enrolment" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return auth.setupMfa(principal.userId);
    },
  });

  app.post("/v1/auth/mfa/enable", {
    schema: { tags: ["mfa"], summary: "Confirm TOTP enrolment" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(MfaEnableInput, req.body);
      const result = await auth.enableMfa(principal.userId, input.code);
      await audit(db, "identity", {
        actorId: principal.userId, action: "user.mfa_enabled", resourceType: "user",
        resourceId: principal.userId, requestId: req.id, ip: clientIp(req.headers as any, req.ip),
      });
      return result;
    },
  });

  app.post("/v1/auth/mfa/disable", {
    schema: { tags: ["mfa"], summary: "Disable TOTP" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(MfaDisableInput, req.body);
      const result = await auth.disableMfa(principal.userId, input.password, input.code);
      await audit(db, "identity", {
        actorId: principal.userId, action: "user.mfa_disabled", resourceType: "user",
        resourceId: principal.userId, requestId: req.id,
      });
      return result;
    },
  });

  app.get("/v1/auth/sessions", {
    schema: { tags: ["auth"], summary: "List active sessions" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const rows = await repo.listSessions(db, principal.userId);
      return { sessions: rows };
    },
  });

  app.delete("/v1/auth/sessions/:id", {
    schema: { tags: ["auth"], summary: "Revoke one session" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const { id } = req.params as { id: string };
      const rows = await db.query<{ user_id: string }>(
        "SELECT user_id FROM identity.sessions WHERE id = $1 AND revoked_at IS NULL",
        [id],
      );
      if (!rows[0] || rows[0].user_id !== principal.userId) throw badRequest("Session not found");
      await repo.revokeSession(db, id, "user_revoked");
      return { ok: true };
    },
  });

  app.get("/v1/admin/users", {
    schema: { tags: ["admin"], summary: "Search accounts (administrator)" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const q = req.query as { q?: string; status?: string; kind?: string; limit?: string };
      const limit = Math.min(Number(q.limit) || 50, 200);
      const rows = await db.query(
        "SELECT id, email, full_name, kind, country, status, email_verified_at, mfa_enabled, created_at, last_login_at " +
          "FROM identity.users WHERE deleted_at IS NULL " +
          "AND ($1::text IS NULL OR email ILIKE '%' || $1 || '%' OR full_name ILIKE '%' || $1 || '%') " +
          "AND ($2::text IS NULL OR status = $2) AND ($3::text IS NULL OR kind = $3) " +
          "ORDER BY created_at DESC LIMIT $4",
        [q.q ?? null, q.status ?? null, q.kind ?? null, limit],
      );
      return { users: rows };
    },
  });

  app.patch("/v1/admin/users/:id/status", {
    schema: { tags: ["admin"], summary: "Suspend or reactivate an account" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const { id } = req.params as { id: string };
      const input = parse(z.object({ status: z.enum(["active", "suspended"]) }), req.body);
      if (id === principal.userId && input.status === "suspended") throw forbidden("You cannot suspend your own account");
      const rows = await db.query("UPDATE identity.users SET status = $2, updated_at = now() WHERE id = $1 RETURNING id", [id, input.status]);
      if (!rows[0]) throw badRequest("Account not found");
      if (input.status === "suspended") await repo.revokeAllSessions(db, id, "administrator_suspension");
      await audit(db, "identity", {
        actorId: principal.userId, actorType: "admin", action: "user.status_changed", resourceType: "user",
        resourceId: id, requestId: req.id, ip: clientIp(req.headers as any, req.ip), metadata: { status: input.status },
      });
      return { id, status: input.status };
    },
  });

  app.get("/v1/admin/audit", {
    schema: { tags: ["admin"], summary: "Read the audit trail" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "audit.read");
      const q = req.query as { resourceType?: string; action?: string; limit?: string };
      const rows = await db.query(
        "SELECT id, occurred_at, actor_id, actor_type, action, resource_type, resource_id, outcome, request_id, metadata " +
          "FROM identity.audit_log WHERE ($1::text IS NULL OR resource_type = $1) AND ($2::text IS NULL OR action = $2) " +
          "ORDER BY occurred_at DESC LIMIT $3",
        [q.resourceType ?? null, q.action ?? null, Math.min(Number(q.limit) || 50, 200)],
      );
      return { events: rows };
    },
  });

  app.get("/v1/admin/stats", {
    schema: { tags: ["admin"], summary: "Platform account statistics" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const rows = await db.query<any>(
        "SELECT count(*)::int AS total, " +
          "count(*) FILTER (WHERE status = 'active')::int AS active, " +
          "count(*) FILTER (WHERE status = 'suspended')::int AS suspended, " +
          "count(*) FILTER (WHERE email_verified_at IS NOT NULL)::int AS verified, " +
          "count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new_7d FROM identity.users WHERE deleted_at IS NULL",
      );
      const kinds = await db.query("SELECT kind, count(*)::int AS count FROM identity.users WHERE deleted_at IS NULL GROUP BY kind ORDER BY count DESC");
      return { totals: rows[0] ?? {}, kinds };
    },
  });

  app.post("/v1/internal/verification-token", {
    schema: { tags: ["internal"], summary: "Issue a verification token for the notification service", hide: true },
    handler: async (req) => {
      const input = parse(InternalTokenInput, req.body);
      const secret = req.headers["x-internal-secret"];
      if (typeof secret !== "string") throw badRequest("Missing internal credential");
      return auth.internalVerificationToken(input.userId, input.purpose, secret);
    },
  });

  app.post("/v1/internal/users/role", {
    schema: { tags: ["internal"], summary: "Grant a role to an account (operations)", hide: true },
    handler: async (req) => {
      const secret = req.headers["x-internal-secret"];
      if (typeof secret !== "string" || secret !== deps.internalSecret) throw badRequest("Missing internal credential");
      const input = parse(z.object({ email: z.string().email().max(254), role: z.string().min(3).max(40) }), req.body);
      const user = await repo.findUserByEmail(db, input.email.toLowerCase());
      if (!user) throw badRequest("Account not found");
      await db.query(
        "INSERT INTO identity.user_roles (user_id, role, tenant_id) VALUES ($1,$2,$3) ON CONFLICT (user_id, role) DO NOTHING",
        [user.id, input.role, user.tenant_id],
      );
      await audit(db, "identity", {
        actorId: user.id, actorType: "system", action: "user.role_granted", resourceType: "user",
        resourceId: user.id, requestId: req.id, metadata: { role: input.role },
      });
      return { ok: true, userId: user.id, role: input.role };
    },
  });

  app.patch("/v1/internal/users/:id/organisation", {
    schema: { tags: ["internal"], summary: "Attach an organisation to a user (employer service)", hide: true },
    handler: async (req) => {
      const secret = req.headers["x-internal-secret"];
      if (typeof secret !== "string" || secret !== deps.internalSecret) throw badRequest("Missing internal credential");
      const { id } = req.params as { id: string };
      const body = parse(z.object({ organisationId: z.string().min(3), tenantId: z.string().min(3) }), req.body);
      await repo.setOrganisation(db, id, body.organisationId, body.tenantId);
      return { ok: true };
    },
  });
}
