import { fileURLToPath } from "node:url";
import path from "node:path";
import QRCode from "qrcode";
import { z } from "zod";
import {
  audit, authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt,
  loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox, runMigrations,
  sharedTablesSQL, shortCode, startOutboxPublisher, createLogger, requirePermission, forbidden, conflict, unprocessable,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("referrals");
const PORT = envInt("REFERRALS_PORT", 4012);
const SCHEMA = "referrals";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const SIGNUP_POINTS = 10;
const HIRE_POINTS = 100;

const InviteInput = z.object({
  channel: z.enum(["link", "email", "whatsapp", "telegram", "linkedin", "qr"]).default("link"),
  email: z.string().email().max(254).optional(),
  programme: z.enum(["standard", "student", "graduate", "employer", "recruiter", "university", "partner", "classmate", "alumni", "job"]).default("standard"),
  jobId: z.string().max(80).optional(),
  campaignId: z.string().max(80).optional(),
  expiresInDays: z.number().int().min(1).max(365).default(30),
});

function clientIpOf(req: any): string | null {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string") return cf;
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string") return xff.split(",")[0]!.trim();
  return req.ip ?? null;
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/referrals") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const webUrl = optionalEnv("PUBLIC_WEB_URL") ?? "http://localhost:3000";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function ensureCode(userId: string): Promise<string> {
    const existing = await db.query<{ code: string }>("SELECT code FROM referrals.codes WHERE user_id = $1", [userId]);
    if (existing[0]) return existing[0].code;
    let code = shortCode(8);
    const clash = await db.query("SELECT 1 FROM referrals.codes WHERE code = $1", [code]);
    if (clash.length) code = shortCode(10);
    await db.query("INSERT INTO referrals.codes (id, user_id, code) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING", [newId("rc"), userId, code]);
    const rows = await db.query<{ code: string }>("SELECT code FROM referrals.codes WHERE user_id = $1", [userId]);
    return rows[0]!.code;
  }

  async function credit(userId: string, points: number, reason: string, reference: string, tx?: any) {
    const run = async (q: any) => {
      await q("INSERT INTO referrals.wallets (user_id, points) VALUES ($1,$2) " +
        "ON CONFLICT (user_id) DO UPDATE SET points = referrals.wallets.points + $2, updated_at = now()", [userId, points]);
      await q("INSERT INTO referrals.ledger (id, user_id, delta, reason, reference) VALUES ($1,$2,$3,$4,$5)",
        [newId("led"), userId, points, reason, reference]);
    };
    if (tx) return run(tx.query.bind(tx));
    await db.transaction((t) => run(t.query.bind(t)));
  }

  async function wallet(userId: string): Promise<number> {
    const rows = await db.query<{ points: number }>("SELECT points FROM referrals.wallets WHERE user_id = $1", [userId]);
    return rows[0]?.points ?? 0;
  }

  async function sharedStats(userId: string, code: string) {
    const rows = await db.query<any>(
      "SELECT count(*)::int AS invited, " +
        "count(*) FILTER (WHERE status = 'signed_up')::int AS signed_up, " +
        "count(*) FILTER (WHERE status = 'completed')::int AS completed " +
        "FROM referrals.referrals WHERE referrer_id = $1", [userId],
    );
    return {
      code,
      link: webUrl + "/register?ref=" + code,
      invited: rows[0]?.invited ?? 0,
      signedUp: rows[0]?.signed_up ?? 0,
      completed: rows[0]?.completed ?? 0,
      points: await wallet(userId),
      rules: { signupPoints: SIGNUP_POINTS, hirePoints: HIRE_POINTS, note: "Points vest after the referred account verifies its email. Self-referral is blocked." },
    };
  }

  const service = await createService({
    name: "referrals",
    version: "1.0.0",
    port: PORT,
    description: "Referral codes, invitation attribution, reward wallets and conversion tracking.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: {
          "user.registered": async (evt) => {
            const code = (evt.payload.referralCode as string | undefined)?.toUpperCase();
            const refereeId = evt.payload.userId as string;
            if (!code) return;
            const codes = await db.query<{ user_id: string }>("SELECT user_id FROM referrals.codes WHERE upper(code) = $1", [code]);
            const referrer = codes[0]?.user_id;
            if (!referrer || referrer === refereeId) return;
            const dupe = await db.query("SELECT 1 FROM referrals.referrals WHERE referee_id = $1", [refereeId]);
            if (dupe.length) return;
            await db.transaction(async (tx) => {
              await tx.query(
                "INSERT INTO referrals.referrals (id, referrer_id, referee_id, code, channel, status) " +
                  "VALUES ($1,$2,$3,$4,'link','signed_up')",
                [newId("rf"), referrer, refereeId, code],
              );
              await tx.query(
                "INSERT INTO referrals.wallets (user_id, points) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET points = referrals.wallets.points + $2",
                [referrer, SIGNUP_POINTS],
              );
              await tx.query(
                "INSERT INTO referrals.ledger (id, user_id, delta, reason, reference) VALUES ($1,$2,$3,'referral_signup',$4)",
                [newId("led"), referrer, SIGNUP_POINTS, refereeId],
              );
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "referral.conversion.completed", aggregateType: "referral", aggregateId: refereeId,
                payload: { referrerId: referrer, refereeId, code, stage: "signup", points: SIGNUP_POINTS },
              });
            });
          },
          "offer.accepted": async (evt) => {
            const refereeId = evt.payload.candidateId as string;
            const rows = await db.query<any>(
              "SELECT id, referrer_id FROM referrals.referrals WHERE referee_id = $1 AND status <> 'completed' LIMIT 1", [refereeId],
            );
            const referral = rows[0];
            if (!referral) return;
            await db.transaction(async (tx) => {
              await tx.query("UPDATE referrals.referrals SET status = 'completed', converted_at = now(), reward_points = $2 WHERE id = $1",
                [referral.id, HIRE_POINTS]);
              await tx.query(
                "INSERT INTO referrals.wallets (user_id, points) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET points = referrals.wallets.points + $2",
                [referral.referrer_id, HIRE_POINTS]);
              await tx.query(
                "INSERT INTO referrals.ledger (id, user_id, delta, reason, reference) VALUES ($1,$2,$3,'referral_hire',$4)",
                [newId("led"), referral.referrer_id, HIRE_POINTS, referral.id]);
              await emitEvent(tx, SCHEMA, SCHEMA, {
                type: "referral.conversion.completed", aggregateType: "referral", aggregateId: referral.id,
                payload: { referrerId: referral.referrer_id, refereeId, stage: "hire", points: HIRE_POINTS },
              });
            });
          },
        },
      });

      app.get("/v1/referrals/me", {
        schema: { tags: ["referrals"], summary: "My referral code, link, stats and wallet" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const code = await ensureCode(principal.userId);
          return sharedStats(principal.userId, code);
        },
      });

      app.post("/v1/referrals/invite", {
        schema: { tags: ["referrals"], summary: "Create an invitation (rate limited per user)" },
        config: { rateLimit: { max: 30, timeWindow: "1 hour", keyGenerator: (req: any) => "ref:" + (req.headers.authorization ?? req.ip) } },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(InviteInput, req.body);
          const prefs = await db.query<{ invitations_enabled: boolean }>("SELECT invitations_enabled FROM referrals.preferences WHERE user_id = $1", [principal.userId]);
          if (prefs[0] && prefs[0].invitations_enabled === false) throw forbidden("Invitations are disabled for this account");
          if (input.programme === "job" && !input.jobId) throw unprocessable("jobId is required for job invitations");
          const code = await ensureCode(principal.userId);
          const id = newId("rf");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO referrals.referrals (id, referrer_id, code, channel, status, programme, job_id, campaign_id, expires_at, ip) " +
                "VALUES ($1,$2,$3,$4,'invited',$5,$6,$7, now() + ($8 || ' days')::interval, $9)",
              [id, principal.userId, code, input.channel, input.programme, input.jobId ?? null,
               input.campaignId ?? null, String(input.expiresInDays), clientIpOf(req)],
            );
            await emitEvent(tx, SCHEMA, SCHEMA, {
              type: "referral.invitation.created", aggregateType: "referral", aggregateId: id,
              payload: { referralId: id, referrerId: principal.userId, code, channel: input.channel, email: input.email ?? null },
            });
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, action: "referral.invited", resourceType: "referral", resourceId: id, requestId: req.id,
          });
          reply.code(201);
          return { id, link: webUrl + "/register?ref=" + code, channel: input.channel, programme: input.programme, qr: webUrl + "/api/referral-qr" };
        },
      });

      app.get("/v1/referrals", {
        schema: { tags: ["referrals"], summary: "Referrals I created" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT id, channel, status, reward_points, created_at, converted_at FROM referrals.referrals " +
              "WHERE referrer_id = $1 ORDER BY created_at DESC LIMIT 100", [principal.userId],
          );
          return { referrals: rows };
        },
      });

      app.get("/v1/referrals/wallet", {
        schema: { tags: ["referrals"], summary: "Wallet balance and ledger" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const ledger = await db.query(
            "SELECT delta, reason, created_at FROM referrals.ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
            [principal.userId],
          );
          return { points: await wallet(principal.userId), ledger };
        },
      });

      app.get("/v1/referrals/qr.svg", {
        schema: { tags: ["referrals"], summary: "QR code for the personal referral link" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const code = await ensureCode(principal.userId);
          const svg = await QRCode.toString(webUrl + "/register?ref=" + code, { type: "svg", margin: 1, width: 240 });
          reply.header("content-type", "image/svg+xml").header("cache-control", "private, max-age=300");
          return reply.send(svg);
        },
      });

      app.get("/v1/referrals/preferences", {
        schema: { tags: ["referrals"], summary: "Invitation preferences" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT invitations_enabled FROM referrals.preferences WHERE user_id = $1", [principal.userId]);
          return { invitationsEnabled: rows[0]?.invitations_enabled ?? true };
        },
      });

      app.put("/v1/referrals/preferences", {
        schema: { tags: ["referrals"], summary: "Enable or disable invitations" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ invitationsEnabled: z.boolean() }), req.body);
          await db.query(
            "INSERT INTO referrals.preferences (user_id, invitations_enabled) VALUES ($1,$2) " +
              "ON CONFLICT (user_id) DO UPDATE SET invitations_enabled = $2, updated_at = now()",
            [principal.userId, input.invitationsEnabled],
          );
          return { invitationsEnabled: input.invitationsEnabled };
        },
      });

      app.post("/v1/referrals/redeem", {
        schema: { tags: ["referrals"], summary: "Request a reward redemption" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ points: z.number().int().min(10).max(100000), note: z.string().max(300).optional() }), req.body);
          const balance = await wallet(principal.userId);
          if (input.points > balance) throw unprocessable("You only have " + balance + " points");
          const pending = await db.query("SELECT 1 FROM referrals.redemption_requests WHERE user_id = $1 AND status = 'pending'", [principal.userId]);
          if (pending.length) throw conflict("You already have a pending redemption request");
          const id = newId("rdm");
          await db.query(
            "INSERT INTO referrals.redemption_requests (id, user_id, points, note) VALUES ($1,$2,$3,$4)",
            [id, principal.userId, input.points, input.note ?? null],
          );
          reply.code(201);
          return { id, points: input.points, status: "pending" };
        },
      });

      app.get("/v1/referrals/redemptions", {
        schema: { tags: ["referrals"], summary: "My redemption requests" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT id, points, status, note, created_at, reviewed_at FROM referrals.redemption_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
            [principal.userId],
          );
          return { redemptions: rows };
        },
      });

      app.get("/v1/admin/redemptions", {
        schema: { tags: ["admin"], summary: "Redemption queue (administrator)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "referrals.manage");
          const rows = await db.query(
            "SELECT id, user_id, points, status, note, created_at FROM referrals.redemption_requests WHERE status = 'pending' ORDER BY created_at ASC LIMIT 100",
          );
          return { redemptions: rows };
        },
      });

      app.post("/v1/admin/redemptions/:id/review", {
        schema: { tags: ["admin"], summary: "Approve or reject a reward redemption" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "referrals.manage");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ approve: z.boolean(), note: z.string().max(300).optional() }), req.body);
          const rows = await db.query<any>("SELECT * FROM referrals.redemption_requests WHERE id = $1", [id]);
          const request = rows[0];
          if (!request) throw notFound("Redemption request not found");
          if (request.status !== "pending") throw conflict("This request was already reviewed");
          const balance = await wallet(request.user_id);
          if (input.approve && request.points > balance) throw unprocessable("Wallet balance changed; request exceeds balance");
          await db.transaction(async (tx) => {
            await tx.query(
              "UPDATE referrals.redemption_requests SET status = $2, reviewed_by = $3, reviewed_at = now(), note = COALESCE($4, note) WHERE id = $1",
              [id, input.approve ? "approved" : "rejected", principal.userId, input.note ?? null],
            );
            if (input.approve) {
              await tx.query(
                "UPDATE referrals.wallets SET points = points - $2, updated_at = now() WHERE user_id = $1",
                [request.user_id, request.points],
              );
              await tx.query(
                "INSERT INTO referrals.ledger (id, user_id, delta, reason, reference) VALUES ($1,$2,$3,'redemption_approved',$4)",
                [newId("led"), request.user_id, -request.points, id],
              );
            }
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, actorType: "admin", action: "referral.redemption_reviewed",
            resourceType: "redemption", resourceId: id, requestId: req.id, metadata: { approve: input.approve },
          });
          return { id, status: input.approve ? "approved" : "rejected" };
        },
      });

      app.post("/v1/admin/referrals/:id/reverse", {
        schema: { tags: ["admin"], summary: "Reverse a referral reward for fraud or a returned hire" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "referrals.manage");
          const { id } = req.params as { id: string };
          const input = parse(z.object({ reason: z.string().min(3).max(300), points: z.number().int().min(1).max(10000).optional() }), req.body);
          const rows = await db.query<any>("SELECT * FROM referrals.referrals WHERE id = $1", [id]);
          const referral = rows[0];
          if (!referral) throw notFound("Referral not found");
          if (referral.status === "reversed") throw conflict("Referral already reversed");
          const points = input.points ?? (referral.status === "completed" ? HIRE_POINTS : SIGNUP_POINTS);
          await db.transaction(async (tx) => {
            await tx.query("UPDATE referrals.referrals SET status = 'reversed' WHERE id = $1", [id]);
            await tx.query(
              "UPDATE referrals.wallets SET points = GREATEST(0, points - $2), updated_at = now() WHERE user_id = $1",
              [referral.referrer_id, points],
            );
            await tx.query(
              "INSERT INTO referrals.ledger (id, user_id, delta, reason, reference) VALUES ($1,$2,$3,'referral_reversed',$4)",
              [newId("led"), referral.referrer_id, -points, id],
            );
          });
          await audit(db, SCHEMA, {
            actorId: principal.userId, actorType: "admin", action: "referral.reversed",
            resourceType: "referral", resourceId: id, requestId: req.id, metadata: { points, reason: input.reason },
          });
          return { id, reversedPoints: points, status: "reversed" };
        },
      });

      app.get("/v1/admin/referrals/analytics", {
        schema: { tags: ["admin"], summary: "Referral programme analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "referrals.manage");
          const byProgramme = await db.query(
            "SELECT programme, count(*)::int AS invited, count(*) FILTER (WHERE status IN ('signed_up','completed'))::int AS converted, " +
              "count(*) FILTER (WHERE status = 'completed')::int AS hired FROM referrals.referrals GROUP BY programme ORDER BY invited DESC",
          );
          const byChannel = await db.query(
            "SELECT channel, count(*)::int AS invited FROM referrals.referrals GROUP BY channel ORDER BY invited DESC",
          );
          const totals = await db.query<any>(
            "SELECT count(*)::int AS invited, count(*) FILTER (WHERE status = 'completed')::int AS hired, " +
              "count(DISTINCT referrer_id)::int AS referrers, " +
              "(SELECT coalesce(sum(delta), 0)::int FROM referrals.ledger WHERE delta > 0) AS points_awarded FROM referrals.referrals",
          );
          const invitesPerReferrer = totals[0]?.referrers ? (totals[0].invited / totals[0].referrers) : 0;
          const conversionRate = totals[0]?.invited ? (totals[0].hired / totals[0].invited) : 0;
          return {
            totals: { ...totals[0], conversionRate: Number(conversionRate.toFixed(3)), viralCoefficient: Number(invitesPerReferrer.toFixed(2)) },
            byProgramme, byChannel,
          };
        },
      });

      app.post("/v1/admin/referrals/campaigns", {
        schema: { tags: ["admin"], summary: "Create a referral campaign" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "referrals.manage");
          const input = parse(z.object({
            name: z.string().min(2).max(80),
            programme: z.enum(["standard", "student", "graduate", "employer", "recruiter", "university", "partner", "classmate", "alumni", "job"]).default("standard"),
            codePrefix: z.string().max(8).optional(),
            endsAt: z.string().datetime().optional(),
          }), req.body);
          const id = newId("cmp");
          await db.query(
            "INSERT INTO referrals.campaigns (id, name, programme, code_prefix, ends_at, created_by) VALUES ($1,$2,$3,$4,$5,$6)",
            [id, input.name, input.programme, input.codePrefix ?? null, input.endsAt ?? null, principal.userId],
          );
          reply.code(201);
          return { id, name: input.name };
        },
      });

      app.get("/v1/admin/referrals/campaigns", {
        schema: { tags: ["admin"], summary: "Referral campaigns" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "referrals.manage");
          const rows = await db.query(
            "SELECT c.id, c.name, c.programme, c.code_prefix, c.active, c.starts_at, c.ends_at, " +
              "count(r.id)::int AS referrals FROM referrals.campaigns c LEFT JOIN referrals.referrals r ON r.campaign_id = c.id " +
              "GROUP BY c.id ORDER BY c.created_at DESC",
          );
          return { campaigns: rows };
        },
      });

      app.get("/v1/referrals/leaderboard", {
        schema: { tags: ["referrals"], summary: "Top referrers (privacy-safe: no personal data)", security: [] },
        handler: async () => {
          const rows = await db.query(
            "SELECT w.points, count(r.id)::int AS conversions FROM referrals.wallets w " +
              "LEFT JOIN referrals.referrals r ON r.referrer_id = w.user_id AND r.status = 'completed' " +
              "GROUP BY w.user_id, w.points ORDER BY w.points DESC LIMIT 10",
          );
          return { leaderboard: rows.map((row: any, index: number) => ({ rank: index + 1, points: row.points, conversions: row.conversions })) };
        },
      });
    },
  });
  service.app.log.info("referrals ready");
}

main().catch((err) => { log.error({ err }, "referrals failed to start"); process.exit(1); });
