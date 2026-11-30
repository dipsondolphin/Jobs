import { emitEvent } from "@dexxa/kernel";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { LoginInput, RegisterInput } from "@dexxa/contracts";
import { audit, clientIp, parse, badRequest, requirePermission, forbidden, unauthorized, sha256, randomToken, newId, notFound, optionalEnv } from "@dexxa/kernel";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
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
  keyHistory?: Array<Record<string, unknown>>;
  rotateKeys?: () => Promise<string>;
}

export async function registerRoutes(app: FastifyInstance, deps: RouteDeps): Promise<void> {
  const helpers = authHelpers(deps.verifier);
  const { auth, db } = deps;

  app.get("/.well-known/jwks.json", {
    schema: { tags: ["system"], summary: "JSON Web Key Set used to verify access tokens" },
    handler: async () => ({ keys: [deps.keys.jwk, ...(deps.keyHistory ?? [])] }),
  });

  app.post("/v1/auth/register", {
    schema: { tags: ["auth"], summary: "Create an account", security: [] },
    config: { rateLimit: { max: Number(process.env.REGISTER_RATE_LIMIT_MAX ?? 20), timeWindow: "1 minute" } },
    handler: async (req, reply) => {
      const input = parse(RegisterInput, req.body);
      await verifyCaptcha(req, input.captchaToken);
      if (input.dateOfBirth) {
        const birth = new Date(input.dateOfBirth);
        const age = (Date.now() - birth.getTime()) / (365.25 * 86_400_000);
        if (age < 16) throw badRequest("You must be at least 16 to create an account");
      }
      const result = await auth.register(input, {
        ip: clientIp(req.headers as any, req.ip),
        userAgent: req.headers["user-agent"],
        requestId: req.id,
      });
      await db.query("INSERT INTO identity.terms_acceptances (id, user_id, terms_version, ip, user_agent) VALUES ($1,$2,$3,$4,$5)",
        [newId("trm"), result.user.id, "2026-11-01", clientIp(req.headers as any, req.ip) ?? null, req.headers["user-agent"] ?? null]);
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
      await verifyCaptcha(req, input.captchaToken);
      const ip = clientIp(req.headers as any, req.ip) ?? null;
      const userAgent = req.headers["user-agent"] ?? null;
      const result = await auth.login(input, { ip, userAgent, requestId: req.id });
      const prior = await db.query("SELECT 1 FROM identity.login_events WHERE user_id = $1 AND ip IS NOT DISTINCT FROM $2 AND created_at > now() - interval '30 days' LIMIT 1", [result.user.id, ip]);
      const newIp = prior.length === 0;
      await db.query("INSERT INTO identity.login_events (id, user_id, ip, user_agent, new_ip) VALUES ($1,$2,$3,$4,$5)", [newId("login"), result.user.id, ip, userAgent, newIp]);
      const riskScore = (newIp ? 40 : 0) + (userAgent ? 0 : 10);
      const risk = { score: riskScore, level: riskScore >= 40 ? "medium" : "low", newIp };
      await audit(db, "identity", { actorId: result.user.id, action: "auth.login", resourceType: "session", resourceId: result.tokens.accessToken.slice(0, 12), ip, requestId: req.id });
      return { ...result, security: { newIp }, risk };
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

  app.post("/v1/auth/passwordless/request", {
    schema: { tags: ["auth"], summary: "Request a passwordless sign-in link", security: [] },
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    handler: async (req) => {
      const input = parse(z.object({ email: z.string().trim().email() }), req.body);
      const rows = await db.query<any>("SELECT id FROM identity.users WHERE email_normalized = lower($1) AND status = 'active'", [input.email]);
      if (rows[0]) {
        const raw = randomToken(32);
        await db.query("INSERT INTO identity.magic_links (id, user_id, token_hash, expires_at) VALUES ($1,$2,$3, now() + interval '15 minutes')",
          [newId("ml"), rows[0].id, sha256(raw)]);
        if (process.env.NODE_ENV !== "production") return { sent: true, devToken: raw };
      }
      return { sent: true };
    },
  });

  app.post("/v1/auth/passwordless/verify", {
    schema: { tags: ["auth"], summary: "Verify a passwordless sign-in token", security: [] },
    handler: async (req) => {
      const input = parse(z.object({ token: z.string().min(20).max(200) }), req.body);
      const rows = await db.query<any>("SELECT * FROM identity.magic_links WHERE token_hash = $1", [sha256(input.token)]);
      const link = rows[0];
      if (!link || link.used_at || new Date(link.expires_at).getTime() < Date.now()) throw unauthorized("Invalid or expired sign-in link");
      await db.query("UPDATE identity.magic_links SET used_at = now() WHERE id = $1", [link.id]);
      const tokens = await auth.issueForUser(link.user_id, { ip: clientIp(req.headers as any, req.ip), userAgent: req.headers["user-agent"], requestId: req.id });
      return { tokens };
    },
  });

  app.get("/v1/auth/organisations", {
    schema: { tags: ["auth"], summary: "My organisation memberships" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return { organisations: await db.query("SELECT m.organisation_id, m.role, m.created_at FROM identity.organisation_memberships m WHERE m.user_id = $1 ORDER BY m.created_at", [principal.userId]) };
    },
  });

  app.post("/v1/auth/switch-org", {
    schema: { tags: ["auth"], summary: "Switch active organisation" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ organisationId: z.string().min(2) }), req.body);
      const membership = await db.query<any>("SELECT role FROM identity.organisation_memberships WHERE user_id = $1 AND organisation_id = $2", [principal.userId, input.organisationId]);
      if (!membership[0]) throw forbidden("You are not a member of this organisation");
      await db.query("UPDATE identity.users SET organisation_id = $2 WHERE id = $1", [principal.userId, input.organisationId]);
      const tokens = await auth.issueForUser(principal.userId, { ip: clientIp(req.headers as any, req.ip), userAgent: req.headers["user-agent"], requestId: req.id });
      return { tokens, organisationId: input.organisationId, role: membership[0].role };
    },
  });

  app.post("/v1/orgs/members/invite", {
    schema: { tags: ["org"], summary: "Invite a teammate" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "org.write");
      if (!principal.organisationId) throw forbidden("No organisation context");
      const input = parse(z.object({ email: z.string().trim().email(), role: z.string().min(2).max(40).default("recruiter") }), req.body);
      const raw = randomToken(32);
      const id = newId("invt");
      await db.query("INSERT INTO identity.organisation_invitations (id, organisation_id, email, role, token_hash, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6, now() + interval '7 days')",
        [id, principal.organisationId, input.email.toLowerCase(), input.role, sha256(raw), principal.userId]);
      reply.code(201);
      return { id, role: input.role, devToken: process.env.NODE_ENV === "production" ? undefined : raw };
    },
  });

  app.get("/v1/orgs/members", {
    schema: { tags: ["org"], summary: "Organisation members and invitations" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "org.read");
      const members = await db.query("SELECT m.user_id, m.role, m.created_at, u.email, u.full_name FROM identity.organisation_memberships m JOIN identity.users u ON u.id = m.user_id WHERE m.organisation_id = $1 ORDER BY m.created_at", [principal.organisationId]);
      const invitations = await db.query("SELECT id, email, role, status, expires_at, created_at FROM identity.organisation_invitations WHERE organisation_id = $1 AND status = 'pending' ORDER BY created_at DESC", [principal.organisationId]);
      return { members, invitations };
    },
  });

  app.post("/v1/auth/organisations/accept", {
    schema: { tags: ["org"], summary: "Accept an organisation invitation" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ token: z.string().min(20).max(200) }), req.body);
      const rows = await db.query<any>("SELECT * FROM identity.organisation_invitations WHERE token_hash = $1", [sha256(input.token)]);
      const invite = rows[0];
      if (!invite || invite.status !== "pending" || new Date(invite.expires_at).getTime() < Date.now()) throw unauthorized("Invalid or expired invitation");
      if (principal.email && String(principal.email).toLowerCase() !== String(invite.email).toLowerCase()) throw forbidden("Invitation is for a different email address");
      await db.transaction(async (tx) => {
        await tx.query("UPDATE identity.organisation_invitations SET status = 'accepted' WHERE id = $1", [invite.id]);
        await tx.query("INSERT INTO identity.organisation_memberships (id, user_id, organisation_id, role, invited_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id, organisation_id) DO NOTHING",
          [newId("mem"), principal.userId, invite.organisation_id, invite.role, invite.invited_by]);
      });
      return { organisationId: invite.organisation_id, role: invite.role };
    },
  });

  app.patch("/v1/orgs/members/:userId", {
    schema: { tags: ["org"], summary: "Change a member role" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "org.write");
      const input = parse(z.object({ role: z.string().min(2).max(40) }), req.body);
      await db.query("UPDATE identity.organisation_memberships SET role = $3 WHERE user_id = $1 AND organisation_id = $2", [(req.params as any).userId, principal.organisationId, input.role]);
      return { updated: true, role: input.role };
    },
  });

  app.delete("/v1/orgs/members/:userId", {
    schema: { tags: ["org"], summary: "Remove a member" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "org.write");
      await db.query("DELETE FROM identity.organisation_memberships WHERE user_id = $1 AND organisation_id = $2", [(req.params as any).userId, principal.organisationId]);
      return { removed: true };
    },
  });

  app.get("/v1/auth/login-events", {
    schema: { tags: ["auth"], summary: "Recent sign-ins" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return { events: await db.query("SELECT id, ip, user_agent, new_ip, created_at FROM identity.login_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [principal.userId]) };
    },
  });

  const scimToken = () => {
    const configured = optionalEnv("SCIM_TOKEN");
    if (configured) return configured;
    return process.env.NODE_ENV === "production" ? null : "dev-scim-token";
  };
  const requireScim = (req: any) => {
    const token = scimToken();
    if (!token) throw new AppError(503, "scim_disabled", "SCIM is not configured");
    if (req.headers.authorization !== "Bearer " + token) throw unauthorized("Invalid SCIM token");
  };

  app.get("/v1/scim/v2/Users", {
    schema: { tags: ["scim"], summary: "SCIM list users", security: [] },
    handler: async (req) => {
      requireScim(req);
      const rows = await db.query<any>("SELECT id, email, full_name, status, created_at FROM identity.users WHERE status <> 'merged' ORDER BY created_at DESC LIMIT 100");
      return { schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"], totalResults: rows.length, Resources: rows.map((row) => ({ id: row.id, userName: row.email, name: { formatted: row.full_name }, active: row.status === "active" })) };
    },
  });

  app.post("/v1/scim/v2/Users", {
    schema: { tags: ["scim"], summary: "SCIM create user", security: [] },
    handler: async (req, reply) => {
      requireScim(req);
      const input = parse(z.object({ userName: z.string().email(), name: z.object({ givenName: z.string().optional(), familyName: z.string().optional() }).optional(), active: z.boolean().default(true) }), req.body);
      const fullName = [input.name?.givenName, input.name?.familyName].filter(Boolean).join(" ") || input.userName.split("@")[0];
      const result = await auth.register({ email: input.userName, password: "Scim!" + randomToken(16), fullName, kind: "candidate", country: "NG", locale: "en", acceptedTerms: true }, { ip: "scim", userAgent: "scim", requestId: req.id });
      reply.code(201);
      return { id: result.user.id, userName: input.userName, name: { formatted: fullName }, active: true };
    },
  });

  app.patch("/v1/scim/v2/Users/:id", {
    schema: { tags: ["scim"], summary: "SCIM update user", security: [] },
    handler: async (req) => {
      requireScim(req);
      const input = parse(z.object({ active: z.boolean().optional() }), req.body);
      if (typeof input.active === "boolean") await db.query("UPDATE identity.users SET status = $2 WHERE id = $1", [(req.params as any).id, input.active ? "active" : "suspended"]);
      return { id: (req.params as any).id, active: input.active ?? true };
    },
  });

  app.delete("/v1/scim/v2/Users/:id", {
    schema: { tags: ["scim"], summary: "SCIM deactivate user", security: [] },
    handler: async (req, reply) => {
      requireScim(req);
      await db.query("UPDATE identity.users SET status = 'deleted' WHERE id = $1", [(req.params as any).id]);
      reply.code(204);
      return null;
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

  app.get("/v1/admin/custom-roles", {
    schema: { tags: ["admin"], summary: "Custom roles" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      return { roles: await db.query("SELECT id, name, description, permissions, created_at FROM identity.custom_roles ORDER BY name") };
    },
  });

  app.post("/v1/admin/custom-roles", {
    schema: { tags: ["admin"], summary: "Create a custom role" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const input = parse(z.object({ name: z.string().min(2).max(60), description: z.string().max(300).optional(), permissions: z.array(z.string().min(2).max(60)).min(1).max(50) }), req.body);
      const id = newId("role");
      await db.query("INSERT INTO identity.custom_roles (id, name, description, permissions, created_by) VALUES ($1,$2,$3,$4,$5)", [id, input.name, input.description ?? null, input.permissions, principal.userId]);
      await audit(db, "identity", { actorId: principal.userId, action: "admin.custom_role_created", resourceType: "role", resourceId: id, requestId: req.id });
      reply.code(201);
      return { id, name: input.name, permissions: input.permissions };
    },
  });

  app.post("/v1/admin/custom-roles/:id/assign", {
    schema: { tags: ["admin"], summary: "Assign a custom role" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const input = parse(z.object({ userId: z.string() }), req.body);
      const roles = await db.query<any>("SELECT id FROM identity.custom_roles WHERE id = $1", [(req.params as any).id]);
      if (!roles[0]) throw notFound("Role not found");
      await db.query("INSERT INTO identity.user_custom_roles (user_id, role_id, assigned_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [input.userId, roles[0].id, principal.userId]);
      return { assigned: true };
    },
  });

  app.get("/v1/admin/abac-policies", {
    schema: { tags: ["admin"], summary: "ABAC policies" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      return { policies: await db.query("SELECT id, name, effect, subject_role, action, resource, condition, enabled FROM identity.abac_policies ORDER BY created_at DESC") };
    },
  });

  app.post("/v1/admin/abac-policies", {
    schema: { tags: ["admin"], summary: "Create an ABAC policy" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const input = parse(z.object({
        name: z.string().min(2).max(80), effect: z.enum(["allow", "deny"]).default("allow"), subjectRole: z.string().max(60).default("*"),
        action: z.string().min(2).max(80), resource: z.string().min(2).max(80), condition: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}),
      }), req.body);
      const id = newId("abac");
      await db.query("INSERT INTO identity.abac_policies (id, name, effect, subject_role, action, resource, condition, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)",
        [id, input.name, input.effect, input.subjectRole, input.action, input.resource, JSON.stringify(input.condition), principal.userId]);
      reply.code(201);
      return { id };
    },
  });

  app.post("/v1/admin/authorize", {
    schema: { tags: ["admin"], summary: "Evaluate an ABAC decision" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ action: z.string().min(2).max(80), resource: z.string().min(2).max(80), attributes: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}) }), req.body);
      const policies = await db.query<any>("SELECT * FROM identity.abac_policies WHERE enabled = true AND action = $1 AND resource = $2 AND subject_role = ANY($3::text[]) ORDER BY effect ASC",
        [input.action, input.resource, [...(principal.roles ?? []), "*"]]);
      let allowed = false; let matched: string | null = null;
      for (const policy of policies) {
        const condition = policy.condition ?? {};
        if (!Object.entries(condition).every(([key, value]) => input.attributes[key] === value)) continue;
        matched = policy.name; allowed = policy.effect === "allow"; break;
      }
      return { allowed, matched, evaluated: policies.length };
    },
  });

  app.get("/v1/admin/access-reviews", {
    schema: { tags: ["admin"], summary: "Access reviews" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      return { reviews: await db.query("SELECT id, name, status, created_at FROM identity.access_reviews ORDER BY created_at DESC") };
    },
  });

  app.post("/v1/admin/access-reviews", {
    schema: { tags: ["admin"], summary: "Start an access review" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const input = parse(z.object({ name: z.string().min(2).max(100) }), req.body);
      const id = newId("rev");
      await db.transaction(async (tx) => {
        await tx.query("INSERT INTO identity.access_reviews (id, name, created_by) VALUES ($1,$2,$3)", [id, input.name, principal.userId]);
        await tx.query("INSERT INTO identity.access_review_items (id, review_id, user_id, role) SELECT t.id, $1, t.user_id, t.role FROM (SELECT 'ari_' || substr(md5(random()::text), 1, 20) AS id, user_id, role FROM identity.user_roles) t", [id]);
      });
      reply.code(201);
      return { id };
    },
  });

  app.get("/v1/admin/access-reviews/:id", {
    schema: { tags: ["admin"], summary: "Access review detail" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const reviews = await db.query<any>("SELECT * FROM identity.access_reviews WHERE id = $1", [(req.params as any).id]);
      if (!reviews[0]) throw notFound("Review not found");
      return { review: reviews[0], items: await db.query("SELECT id, user_id, role, decision, decided_by, decided_at FROM identity.access_review_items WHERE review_id = $1 ORDER BY user_id", [reviews[0].id]) };
    },
  });

  app.post("/v1/admin/access-reviews/:id/items/:itemId/decide", {
    schema: { tags: ["admin"], summary: "Decide an access review item" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const input = parse(z.object({ decision: z.enum(["keep", "revoke"]) }), req.body);
      const items = await db.query<any>("SELECT * FROM identity.access_review_items WHERE id = $1 AND review_id = $2", [(req.params as any).itemId, (req.params as any).id]);
      if (!items[0]) throw notFound("Review item not found");
      await db.transaction(async (tx) => {
        await tx.query("UPDATE identity.access_review_items SET decision = $2, decided_by = $3, decided_at = now() WHERE id = $1", [items[0].id, input.decision, principal.userId]);
        if (input.decision === "revoke") await tx.query("DELETE FROM identity.user_roles WHERE user_id = $1 AND role = $2", [items[0].user_id, items[0].role]);
      });
      return { id: items[0].id, decision: input.decision };
    },
  });

  app.post("/v1/admin/users/:id/impersonate", {
    schema: { tags: ["admin"], summary: "Issue a short-lived impersonation token" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      const targetId = (req.params as any).id;
      if (targetId === principal.userId) throw badRequest("Cannot impersonate yourself");
      const issued = await auth.impersonate(principal.userId, targetId, 900);
      const id = newId("imp");
      await db.query("INSERT INTO identity.impersonation_sessions (id, actor_id, target_id, session_id) VALUES ($1,$2,$3,$4)", [id, principal.userId, targetId, issued.sessionId]);
      await audit(db, "identity", { actorId: principal.userId, action: "admin.impersonation_started", resourceType: "user", resourceId: targetId, requestId: req.id });
      reply.code(201);
      return { impersonationId: id, accessToken: issued.accessToken, expiresIn: issued.expiresIn };
    },
  });

  app.post("/v1/admin/impersonation/:id/end", {
    schema: { tags: ["admin"], summary: "End impersonation" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.users");
      await db.query("UPDATE identity.impersonation_sessions SET ended_at = now() WHERE id = $1", [(req.params as any).id]);
      return { ended: true };
    },
  });

  app.post("/v1/admin/keys/rotate", {
    schema: { tags: ["admin"], summary: "Rotate the JWT signing key" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "admin.config");
      if (!deps.rotateKeys) throw badRequest("Key rotation is not configured");
      const kid = await deps.rotateKeys();
      await audit(db, "identity", { actorId: principal.userId, action: "admin.signing_key_rotated", resourceType: "key", resourceId: kid, requestId: req.id });
      return { rotated: true, kid };
    },
  });

  const RP_ID = optionalEnv("WEBAUTHN_RP_ID") ?? "localhost";
  const WEBAUTHN_ORIGIN = optionalEnv("WEBAUTHN_ORIGIN") ?? optionalEnv("PUBLIC_WEB_URL") ?? "http://localhost:3000";

  app.get("/v1/auth/passkeys", {
    schema: { tags: ["auth"], summary: "My passkeys" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const rows = await db.query(
        "SELECT id, device_type, backed_up, created_at, last_used_at FROM identity.passkey_credentials WHERE user_id = $1 ORDER BY created_at DESC",
        [principal.userId],
      );
      return { passkeys: rows };
    },
  });

  app.delete("/v1/auth/passkeys/:id", {
    schema: { tags: ["auth"], summary: "Remove a passkey" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const result = await db.query<any>("DELETE FROM identity.passkey_credentials WHERE id = $1 AND user_id = $2 RETURNING id", [(req.params as any).id, principal.userId]);
      if (!result[0]) throw notFound("Passkey not found");
      return { removed: true };
    },
  });

  app.post("/v1/auth/passkeys/register/options", {
    schema: { tags: ["auth"], summary: "Start passkey registration" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const user = await repo.findUserById(db, principal.userId);
      if (!user) throw notFound("User not found");
      const existing = await db.query<any>("SELECT credential_id, transports FROM identity.passkey_credentials WHERE user_id = $1", [user.id]);
      const options = await generateRegistrationOptions({
        rpName: "Dexxa Jobs OS", rpID: RP_ID, userID: Buffer.from(user.id), userName: user.email,
        attestationType: "none", excludeCredentials: existing.map((row) => ({ id: row.credential_id, transports: row.transports })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
      });
      await db.query("INSERT INTO identity.webauthn_challenges (id, user_id, challenge, kind, expires_at) VALUES ($1,$2,$3,'registration', now() + interval '5 minutes')",
        [newId("wac"), user.id, options.challenge]);
      return options;
    },
  });

  app.post("/v1/auth/passkeys/register/verify", {
    schema: { tags: ["auth"], summary: "Finish passkey registration" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ response: z.any() }), req.body);
      const challenges = await db.query<any>("SELECT challenge FROM identity.webauthn_challenges WHERE user_id = $1 AND kind = 'registration' AND expires_at > now() ORDER BY created_at DESC LIMIT 1", [principal.userId]);
      if (!challenges[0]) throw badRequest("No registration challenge in progress");
      const verification = await verifyRegistrationResponse({
        response: input.response, expectedChallenge: challenges[0].challenge,
        expectedOrigin: WEBAUTHN_ORIGIN, expectedRPID: RP_ID,
      });
      if (!verification.verified || !verification.registrationInfo) throw badRequest("Passkey verification failed");
      const credential = verification.registrationInfo.credential;
      await db.transaction(async (tx) => {
        await tx.query(
          "INSERT INTO identity.passkey_credentials (id, user_id, credential_id, public_key, counter, transports, device_type, backed_up) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [newId("pk"), principal.userId, credential.id, Buffer.from(credential.publicKey).toString("base64"), credential.counter,
           credential.transports ?? [], verification.registrationInfo!.credentialDeviceType ?? null, verification.registrationInfo!.credentialBackedUp ?? false],
        );
        await tx.query("DELETE FROM identity.webauthn_challenges WHERE user_id = $1 AND kind = 'registration'", [principal.userId]);
      });
      await audit(db, "identity", { actorId: principal.userId, action: "auth.passkey_registered", resourceType: "passkey", resourceId: credential.id, requestId: req.id });
      return { verified: true };
    },
  });

  app.post("/v1/auth/passkeys/login/options", {
    schema: { tags: ["auth"], summary: "Start passkey sign-in", security: [] },
    handler: async (req) => {
      const input = parse(z.object({ email: z.string().email().max(254) }), req.body);
      const user = await repo.findUserByEmail(db, input.email);
      if (!user) throw unauthorized("No passkey available");
      const credentials = await db.query<any>("SELECT credential_id, transports FROM identity.passkey_credentials WHERE user_id = $1", [user.id]);
      if (credentials.length === 0) throw unauthorized("No passkey available");
      const options = await generateAuthenticationOptions({
        rpID: RP_ID,
        allowCredentials: credentials.map((row) => ({ id: row.credential_id, transports: row.transports })),
        userVerification: "preferred",
      });
      await db.query("INSERT INTO identity.webauthn_challenges (id, user_id, challenge, kind, expires_at) VALUES ($1,$2,$3,'authentication', now() + interval '5 minutes')",
        [newId("wac"), user.id, options.challenge]);
      return options;
    },
  });

  app.post("/v1/auth/passkeys/login/verify", {
    schema: { tags: ["auth"], summary: "Finish passkey sign-in", security: [] },
    handler: async (req) => {
      const input = parse(z.object({ email: z.string().email().max(254), response: z.any() }), req.body);
      const user = await repo.findUserByEmail(db, input.email);
      if (!user) throw unauthorized("Invalid credentials");
      const credentialId = String(input.response?.id ?? "");
      const rows = await db.query<any>("SELECT * FROM identity.passkey_credentials WHERE user_id = $1 AND credential_id = $2", [user.id, credentialId]);
      const credential = rows[0];
      if (!credential) throw unauthorized("Invalid credentials");
      const challenges = await db.query<any>("SELECT challenge FROM identity.webauthn_challenges WHERE user_id = $1 AND kind = 'authentication' AND expires_at > now() ORDER BY created_at DESC LIMIT 1", [user.id]);
      if (!challenges[0]) throw unauthorized("No sign-in challenge in progress");
      const verification = await verifyAuthenticationResponse({
        response: input.response, expectedChallenge: challenges[0].challenge,
        expectedOrigin: WEBAUTHN_ORIGIN, expectedRPID: RP_ID,
        authenticator: {
          credentialID: Buffer.from(credential.credential_id, "base64url"),
          credentialPublicKey: Buffer.from(credential.public_key, "base64"),
          counter: Number(credential.counter),
          transports: credential.transports,
        },
      });
      if (!verification.verified) throw unauthorized("Invalid credentials");
      await db.transaction(async (tx) => {
        await tx.query("UPDATE identity.passkey_credentials SET counter = $2, last_used_at = now() WHERE id = $1", [credential.id, verification.authenticationInfo.newCounter]);
        await tx.query("DELETE FROM identity.webauthn_challenges WHERE user_id = $1 AND kind = 'authentication'", [user.id]);
      });
      const tokens = await auth.issueForUser(user.id, { ip: clientIp(req), userAgent: req.headers["user-agent"], requestId: req.id });
      await audit(db, "identity", { actorId: user.id, action: "auth.passkey_login", resourceType: "passkey", resourceId: credential.id, requestId: req.id });
      return { tokens };
    },
  });

  app.get("/v1/developer/api-keys", {
    schema: { tags: ["developer"], summary: "My API keys" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const rows = await db.query(
        "SELECT k.id, k.name, k.prefix, k.scopes, k.quota_per_day, coalesce(u.issued,0)::int AS issued_today, k.last_used_at, k.expires_at, k.revoked_at, k.created_at FROM identity.api_keys k LEFT JOIN identity.api_key_usage u ON u.key_id = k.id AND u.day = current_date WHERE k.user_id = $1 ORDER BY k.created_at DESC",
        [principal.userId],
      );
      return { keys: rows };
    },
  });

  app.post("/v1/developer/api-keys", {
    schema: { tags: ["developer"], summary: "Create an API key (shown once)" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({
        name: z.string().min(2).max(80),
        scopes: z.array(z.string().max(60)).max(30).default([]),
        expiresInDays: z.number().int().min(1).max(365).default(90), quotaPerDay: z.number().int().min(10).max(100000).default(1000),
      }), req.body);
      const raw = "dxk_" + randomToken(32);
      const prefix = raw.slice(0, 12);
      const id = newId("key");
      const expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString();
      await db.query(
        "INSERT INTO identity.api_keys (id, user_id, name, prefix, key_hash, scopes, expires_at, quota_per_day) VALUES ($1,$2,$3,$4,$5,$6::text[],$7,$8)",
        [id, principal.userId, input.name, prefix, sha256(raw), input.scopes, expiresAt, input.quotaPerDay],
      );
      await audit(db, "identity", { actorId: principal.userId, action: "developer.api_key_created", resourceType: "api_key", resourceId: id, requestId: req.id });
      reply.code(201);
      return { id, name: input.name, key: raw, prefix, scopes: input.scopes, expiresInDays: input.expiresInDays };
    },
  });

  app.delete("/v1/developer/api-keys/:id", {
    schema: { tags: ["developer"], summary: "Revoke an API key" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const result = await db.query<any>("UPDATE identity.api_keys SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id", [(req.params as any).id, principal.userId]);
      if (!result[0]) throw notFound("API key not found");
      return { revoked: true };
    },
  });

  app.post("/v1/auth/api-key/token", {
    schema: { tags: ["auth"], summary: "Exchange an API key for an access token", security: [] },
    handler: async (req, reply) => {
      const input = parse(z.object({ apiKey: z.string().min(20).max(200) }), req.body);
      const rows = await db.query<any>("SELECT * FROM identity.api_keys WHERE key_hash = $1", [sha256(input.apiKey)]);
      const key = rows[0];
      if (!key || key.revoked_at || (key.expires_at && new Date(key.expires_at).getTime() < Date.now())) throw unauthorized("Invalid API key");
      const usageRows = await db.query<{ issued: number }>("SELECT issued FROM identity.api_key_usage WHERE key_id = $1 AND day = current_date", [key.id]);
      const issued = usageRows[0]?.issued ?? 0;
      if (issued >= Number(key.quota_per_day ?? 1000)) {
        reply.code(429);
        return { code: "quota_exceeded", detail: "Daily API quota exceeded for this key", quota: { perDay: key.quota_per_day, issuedToday: issued } };
      }
      await db.transaction(async (tx) => {
        await tx.query("UPDATE identity.api_keys SET last_used_at = now() WHERE id = $1", [key.id]);
        await tx.query("INSERT INTO identity.api_key_usage (key_id, day, issued) VALUES ($1, current_date, 1) ON CONFLICT (key_id, day) DO UPDATE SET issued = identity.api_key_usage.issued + 1", [key.id]);
        await tx.query("INSERT INTO identity.api_key_events (id, key_id, action, detail) VALUES ($1,$2,'token_exchange',$3)", [newId("evt"), key.id, clientIp(req) ?? null]);
      });
      const tokens = await auth.issueScoped(key.user_id, key.scopes ?? [], { ip: clientIp(req), userAgent: req.headers["user-agent"], requestId: req.id });
      return { tokens, scopes: key.scopes, quota: { perDay: key.quota_per_day, issuedToday: issued + 1 } };
    },
  });

  app.get("/v1/developer/oauth-clients", {
    schema: { tags: ["developer"], summary: "My OAuth clients" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return { clients: await db.query("SELECT id, name, client_id, scopes, revoked_at, created_at FROM identity.oauth_clients WHERE owner_user_id = $1 ORDER BY created_at DESC", [principal.userId]) };
    },
  });

  app.post("/v1/developer/oauth-clients", {
    schema: { tags: ["developer"], summary: "Create an OAuth client (client credentials)" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ name: z.string().min(2).max(80), scopes: z.array(z.string().max(60)).min(1).max(30) }), req.body);
      const clientId = "dxc_" + randomToken(16);
      const clientSecret = "dxs_" + randomToken(32);
      const id = newId("oac");
      await db.query("INSERT INTO identity.oauth_clients (id, name, client_id, secret_hash, scopes, owner_user_id) VALUES ($1,$2,$3,$4,$5::text[],$6)",
        [id, input.name, clientId, sha256(clientSecret), input.scopes, principal.userId]);
      reply.code(201);
      return { id, clientId, clientSecret, scopes: input.scopes };
    },
  });

  app.delete("/v1/developer/oauth-clients/:id", {
    schema: { tags: ["developer"], summary: "Revoke an OAuth client" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      await db.query("UPDATE identity.oauth_clients SET revoked_at = now() WHERE id = $1 AND owner_user_id = $2", [(req.params as any).id, principal.userId]);
      return { revoked: true };
    },
  });

  app.post("/v1/oauth/token", {
    schema: { tags: ["auth"], summary: "OAuth2 client-credentials token", security: [] },
    handler: async (req) => {
      const input = parse(z.object({ clientId: z.string().min(4), clientSecret: z.string().min(8), grantType: z.string().optional() }), req.body);
      if (input.grantType && input.grantType !== "client_credentials") throw badRequest("Unsupported grant type");
      const rows = await db.query<any>("SELECT * FROM identity.oauth_clients WHERE client_id = $1", [input.clientId]);
      const client = rows[0];
      if (!client || client.revoked_at || client.secret_hash !== sha256(input.clientSecret)) throw unauthorized("Invalid client credentials");
      const tokens = await auth.issueScoped(client.owner_user_id, client.scopes ?? [], { ip: clientIp(req), userAgent: req.headers["user-agent"], requestId: req.id });
      return { ...tokens, token_type: "Bearer", scope: (client.scopes ?? []).join(" ") };
    },
  });

  app.get("/v1/developer/access-log", {
    schema: { tags: ["developer"], summary: "API key access log" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const rows = await db.query(
        "SELECT e.id, e.action, e.detail, e.created_at, k.name AS key_name, k.prefix FROM identity.api_key_events e " +
          "JOIN identity.api_keys k ON k.id = e.key_id WHERE k.user_id = $1 ORDER BY e.created_at DESC LIMIT 100",
        [principal.userId],
      );
      return { events: rows };
    },
  });

  async function verifyCaptcha(req: any, token: string | undefined) {
    const secret = optionalEnv("TURNSTILE_SECRET");
    if (!secret) return;
    if (!token) throw badRequest("Captcha verification is required");
    const body = new URLSearchParams({ secret, response: token });
    const ip = clientIp(req.headers as any, req.ip);
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = await res.json().catch(() => ({ success: false }));
    if (!data.success) throw forbidden("Captcha verification failed");
  }

  app.get("/v1/auth/consents", {
    schema: { tags: ["privacy"], summary: "My consent records" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const rows = await db.query("SELECT DISTINCT ON (kind) kind, version, granted, created_at FROM identity.consents WHERE user_id = $1 ORDER BY kind, created_at DESC", [principal.userId]);
      return { consents: rows };
    },
  });

  app.post("/v1/auth/consents", {
    schema: { tags: ["privacy"], summary: "Record a consent decision" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ kind: z.enum(["analytics", "marketing", "cookies", "talent_pool", "ai_processing"]), version: z.string().max(20), granted: z.boolean() }), req.body);
      const id = newId("cns");
      await db.query("INSERT INTO identity.consents (id, user_id, kind, version, granted, ip) VALUES ($1,$2,$3,$4,$5,$6)", [id, principal.userId, input.kind, input.version, input.granted, clientIp(req.headers as any, req.ip) ?? null]);
      reply.code(201);
      return { id };
    },
  });

  app.get("/v1/auth/dsar", {
    schema: { tags: ["privacy"], summary: "My data subject requests" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return { requests: await db.query("SELECT id, type, status, notes, created_at, completed_at FROM identity.dsar_requests WHERE user_id = $1 ORDER BY created_at DESC", [principal.userId]) };
    },
  });

  app.post("/v1/auth/dsar", {
    schema: { tags: ["privacy"], summary: "Create a data subject request" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ type: z.enum(["access", "erasure", "portability", "correction", "restriction"]), notes: z.string().max(2000).optional() }), req.body);
      const id = newId("dsr");
      await db.query("INSERT INTO identity.dsar_requests (id, user_id, type, notes) VALUES ($1,$2,$3,$4)", [id, principal.userId, input.type, input.notes ?? null]);
      await audit(db, "identity", { actorId: principal.userId, action: "privacy.dsar_created", resourceType: "dsar", resourceId: id, requestId: req.id });
      reply.code(201);
      return { id, status: "open" };
    },
  });

  app.get("/v1/admin/incidents", {
    schema: { tags: ["admin"], summary: "Security and privacy incidents" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.read");
      return { incidents: await db.query("SELECT id, title, severity, status, description, affected_count, acknowledged_at, acknowledged_by, created_at, resolved_at FROM identity.security_incidents ORDER BY created_at DESC LIMIT 100") };
    },
  });

  app.post("/v1/admin/incidents", {
    schema: { tags: ["admin"], summary: "Record an incident" },
    handler: async (req, reply) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.write");
      const input = parse(z.object({ title: z.string().min(4).max(160), severity: z.enum(["low", "medium", "high", "critical"]), description: z.string().max(5000).optional(), affectedCount: z.number().int().min(0).optional() }), req.body);
      const id = newId("inc");
      await db.query("INSERT INTO identity.security_incidents (id, title, severity, description, affected_count, created_by) VALUES ($1,$2,$3,$4,$5,$6)", [id, input.title, input.severity, input.description ?? null, input.affectedCount ?? null, principal.userId]);
      await audit(db, "identity", { actorId: principal.userId, action: "privacy.incident_created", resourceType: "incident", resourceId: id, requestId: req.id });
      reply.code(201);
      return { id, status: "open" };
    },
  });

  app.post("/v1/admin/incidents/:id/resolve", {
    schema: { tags: ["admin"], summary: "Resolve an incident" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.write");
      const input = parse(z.object({ status: z.enum(["contained", "resolved", "closed"]), notes: z.string().max(2000).optional() }), req.body);
      await db.query("UPDATE identity.security_incidents SET status = $2, description = COALESCE(description || E'\n' || $3, description), resolved_at = now() WHERE id = $1", [(req.params as any).id, input.status, input.notes ?? null]);
      return { updated: true };
    },
  });

  app.post("/v1/admin/incidents/:id/ack", {
    schema: { tags: ["admin"], summary: "Acknowledge an incident" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.write");
      await db.query("UPDATE identity.security_incidents SET acknowledged_at = now(), acknowledged_by = $2 WHERE id = $1", [(req.params as any).id, principal.userId]);
      return { acknowledged: true };
    },
  });

  app.get("/v1/admin/incidents/report", {
    schema: { tags: ["admin"], summary: "Incident report" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.read");
      const byStatus = await db.query("SELECT status, count(*)::int AS n FROM identity.security_incidents GROUP BY status");
      const bySeverity = await db.query("SELECT severity, count(*)::int AS n FROM identity.security_incidents GROUP BY severity");
      const ack = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM identity.security_incidents WHERE acknowledged_at IS NOT NULL");
      return { byStatus, bySeverity, acknowledged: ack[0]?.n ?? 0 };
    },
  });

  app.get("/v1/admin/dsar", {
    schema: { tags: ["admin"], summary: "Data subject requests" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.read");
      return { requests: await db.query("SELECT d.id, d.user_id, d.type, d.status, d.notes, d.created_at, d.completed_at, u.email FROM identity.dsar_requests d LEFT JOIN identity.users u ON u.id = d.user_id ORDER BY d.created_at DESC LIMIT 100") };
    },
  });

  app.post("/v1/admin/dsar/:id/complete", {
    schema: { tags: ["admin"], summary: "Complete a data subject request" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.write");
      const input = parse(z.object({ status: z.enum(["completed", "rejected"]), notes: z.string().max(1000).optional() }), req.body);
      await db.query("UPDATE identity.dsar_requests SET status = $2, notes = COALESCE($3, notes), completed_at = now() WHERE id = $1", [(req.params as any).id, input.status, input.notes ?? null]);
      return { updated: true };
    },
  });

  app.get("/v1/auth/terms-history", {
    schema: { tags: ["auth"], summary: "Terms acceptance history" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      return { acceptances: await db.query("SELECT id, terms_version, accepted_at, ip FROM identity.terms_acceptances WHERE user_id = $1 ORDER BY accepted_at DESC", [principal.userId]) };
    },
  });

  app.get("/v1/auth/export", {
    schema: { tags: ["auth"], summary: "Export my account data" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const [user] = await db.query<any>("SELECT id, email, full_name, kind, country, locale, status, email_verified_at, created_at FROM identity.users WHERE id = $1", [principal.userId]);
      const roles = await db.query("SELECT role FROM identity.user_roles WHERE user_id = $1", [principal.userId]);
      const sessions = await db.query("SELECT id, user_agent, ip, created_at FROM identity.sessions WHERE user_id = $1", [principal.userId]);
      const terms = await db.query("SELECT terms_version, accepted_at FROM identity.terms_acceptances WHERE user_id = $1", [principal.userId]);
      const apiKeys = await db.query("SELECT name, prefix, scopes, created_at FROM identity.api_keys WHERE user_id = $1", [principal.userId]);
      return { exportedAt: new Date().toISOString(), user, roles, sessions, terms, apiKeys };
    },
  });

  app.post("/v1/auth/delete-account", {
    schema: { tags: ["auth"], summary: "Delete my account" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      const input = parse(z.object({ password: z.string().min(1).max(200), confirmation: z.literal("DELETE") }), req.body);
      const [user] = await db.query<any>("SELECT id, email, tenant_id FROM identity.users WHERE id = $1", [principal.userId]);
      if (!user) throw notFound("User not found");
      await auth.login({ email: user.email, password: input.password }, { ip: clientIp(req.headers as any, req.ip), userAgent: req.headers["user-agent"], requestId: req.id });
      await db.transaction(async (tx) => {
        await tx.query("UPDATE identity.users SET status = 'deleted', deleted_at = now() WHERE id = $1", [principal.userId]);
        await tx.query("UPDATE identity.sessions SET revoked_at = now(), revoked_reason = 'account_deleted' WHERE user_id = $1 AND revoked_at IS NULL", [principal.userId]);
        await emitEvent(tx, "identity", "identity", {
          type: "user.deleted", aggregateType: "user", aggregateId: principal.userId,
          payload: { userId: principal.userId, tenantId: user.tenant_id, requestedAt: new Date().toISOString() },
        });
      });
      await audit(db, "identity", { actorId: principal.userId, action: "user.deleted", resourceType: "user", resourceId: principal.userId, requestId: req.id });
      return { deleted: true };
    },
  });

  app.post("/v1/admin/retention/run", {
    schema: { tags: ["admin"], summary: "Run data retention cleanup" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.write");
      const sessions = await db.query<any>("DELETE FROM identity.sessions WHERE expires_at < now() - interval '30 days' RETURNING id");
      const dsar = await db.query<any>("DELETE FROM identity.dsar_requests WHERE status <> 'open' AND completed_at < now() - interval '90 days' RETURNING id");
      const consents = await db.query<any>("DELETE FROM identity.consents WHERE created_at < now() - interval '730 days' RETURNING id");
      await audit(db, "identity", { actorId: principal.userId, action: "privacy.retention_run", resourceType: "retention", resourceId: "run", requestId: req.id });
      return { sessionsDeleted: sessions.length, dsarDeleted: dsar.length, consentsDeleted: consents.length };
    },
  });

  app.get("/v1/admin/users/duplicates", {
    schema: { tags: ["admin"], summary: "Possible duplicate accounts" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.read");
      const rows = await db.query(
        "SELECT lower(full_name) AS name_key, count(*)::int AS n, array_agg(id) AS user_ids FROM identity.users WHERE status <> 'merged' GROUP BY lower(full_name) HAVING count(*) > 1 ORDER BY n DESC LIMIT 50",
      );
      return { groups: rows };
    },
  });

  app.post("/v1/admin/users/:id/merge", {
    schema: { tags: ["admin"], summary: "Merge a duplicate account into a primary account" },
    handler: async (req) => {
      const principal = await helpers.required(req);
      requirePermission(principal, "users.write");
      const input = parse(z.object({ duplicateUserId: z.string().min(2) }), req.body);
      const primaryId = (req.params as any).id;
      if (primaryId === input.duplicateUserId) throw badRequest("Cannot merge an account into itself");
      const rows = await db.query<any>("SELECT id, status FROM identity.users WHERE id = ANY($1::text[])", [[primaryId, input.duplicateUserId]]);
      if (rows.length !== 2) throw notFound("One of the accounts was not found");
      await db.transaction(async (tx) => {
        await tx.query("INSERT INTO identity.user_roles (user_id, role, tenant_id, granted_by) SELECT $1, role, tenant_id, granted_by FROM identity.user_roles WHERE user_id = $2 ON CONFLICT DO NOTHING", [primaryId, input.duplicateUserId]);
        await tx.query("DELETE FROM identity.organisation_memberships WHERE user_id = $2 AND organisation_id IN (SELECT organisation_id FROM identity.organisation_memberships WHERE user_id = $1)", [primaryId, input.duplicateUserId]);
        await tx.query("UPDATE identity.organisation_memberships SET user_id = $1 WHERE user_id = $2", [primaryId, input.duplicateUserId]);
        await tx.query("UPDATE identity.sessions SET revoked_at = now(), revoked_reason = 'merged' WHERE user_id = $1 AND revoked_at IS NULL", [input.duplicateUserId]);
        await tx.query("UPDATE identity.users SET status = 'merged', merged_into = $2 WHERE id = $1", [input.duplicateUserId, primaryId]);
        await tx.query("UPDATE identity.consents SET user_id = $1 WHERE user_id = $2", [primaryId, input.duplicateUserId]);
        await tx.query("UPDATE identity.login_events SET user_id = $1 WHERE user_id = $2", [primaryId, input.duplicateUserId]);
      });
      await audit(db, "identity", { actorId: principal.userId, action: "user.merged", resourceType: "user", resourceId: input.duplicateUserId, requestId: req.id });
      return { primaryUserId: primaryId, mergedUserId: input.duplicateUserId };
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
