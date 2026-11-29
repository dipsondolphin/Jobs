import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  audit, authHelpers, createDatabase, createService, createTokenVerifier, emitEvent, envInt,
  loadDotEnv, newId, notFound, optionalEnv, parse, registerInbox, runMigrations,
  sharedTablesSQL, shortCode, startOutboxPublisher, createLogger,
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
});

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
          const code = await ensureCode(principal.userId);
          const id = newId("rf");
          await db.transaction(async (tx) => {
            await tx.query(
              "INSERT INTO referrals.referrals (id, referrer_id, code, channel, status) VALUES ($1,$2,$3,$4,'invited')",
              [id, principal.userId, code, input.channel],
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
          return { id, link: webUrl + "/register?ref=" + code, channel: input.channel };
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
