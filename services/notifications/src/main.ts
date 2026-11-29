import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, envInt, loadDotEnv,
  newId, optionalEnv, parse, registerInbox, runMigrations, sharedTablesSQL,
  startOutboxPublisher, createLogger, notFound, forbidden,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("notifications");
const PORT = envInt("NOTIFICATIONS_PORT", 4009);
const SCHEMA = "notifications";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

interface Rendered {
  userId: string;
  type: string;
  title: string;
  body: string;
  href?: string;
  email?: { to?: string; subject: string; body: string };
}

function render(event: { type: string; payload: any }): Rendered | null {
  const p = event.payload ?? {};
  switch (event.type) {
    case "user.registered":
      return {
        userId: p.userId, type: "welcome", title: "Welcome to Dexxa Jobs OS",
        body: "Your account is ready. Complete your profile to start matching with verified employers.",
        href: "/onboarding",
        email: { to: p.email, subject: "Welcome to Dexxa Jobs OS", body: "Hello " + (p.fullName ?? "") + ", verify your email to activate your account: " + (p.verifyUrl ?? "/") },
      };
    case "employer.verified":
      return {
        userId: p.userId ?? "", type: "employer_verified", title: "Your organisation is verified",
        body: (p.name ?? "Your organisation") + " now carries a verified badge across the marketplace.",
        href: "/employer",
      };
    case "job.published":
      return null;
    case "application.submitted":
      return {
        userId: p.candidateId, type: "application", title: "Application submitted",
        body: "Your application for " + p.jobTitle + " was received.",
        href: "/applications",
        email: { subject: "Application received: " + p.jobTitle, body: "We have received your application for " + p.jobTitle + "." },
      };
    case "application.shortlisted":
      return {
        userId: p.candidateId, type: "application", title: "You have been shortlisted",
        body: "Great news - you were shortlisted for " + p.jobTitle + ".",
        href: "/applications",
      };
    case "application.rejected":
      return {
        userId: p.candidateId, type: "application", title: "Update on your application",
        body: "The employer has moved forward with other candidates for " + p.jobTitle + ".",
        href: "/applications",
      };
    case "interview.scheduled":
      return {
        userId: p.candidateId, type: "interview", title: "Interview scheduled",
        body: "Your interview for " + p.jobTitle + " is scheduled for " + new Date(p.scheduledAt).toUTCString() + ".",
        href: "/applications",
      };
    case "offer.created":
      return {
        userId: p.candidateId, type: "offer", title: "You received an offer",
        body: "An offer has been issued for " + p.jobTitle + ". Review it in your applications.",
        href: "/applications",
      };
    case "offer.accepted":
      return {
        userId: p.candidateId, type: "offer", title: "Offer accepted",
        body: "Congratulations. Your onboarding with Dexxa HRM will begin shortly.",
        href: "/applications",
      };
    case "job.alert.matched": {
      const params = new URLSearchParams();
      const query = p.query ?? {};
      for (const [key, value] of Object.entries(query)) {
        if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
      }
      return {
        userId: p.userId,
        type: "job_alert",
        title: p.count + " new job match" + (p.count === 1 ? "" : "es") + " for " + (p.name ?? "your saved search"),
        body: (p.jobs ?? []).slice(0, 3).map((job: any) => job.title + " at " + job.company).join(" · ") || "Open the app to review the matches.",
        href: "/jobs" + (params.size ? "?" + params.toString() : ""),
        email: {
          subject: p.count + " new matches for " + (p.name ?? "your saved search"),
          body: "Your saved search found " + p.count + " new vacancies. Open Dexxa Jobs to review them.",
        },
      };
    }
    case "student.career_passport.created":
      return {
        userId: p.userId, type: "career", title: "Career passport ready",
        body: "Your shareable career passport is live. Add it to your CV and applications.",
        href: "/career",
      };
    default:
      return null;
  }
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/notifications") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  async function deliver(rendered: Rendered) {
    if (!rendered.userId) return;
    await db.query(
      "INSERT INTO notifications.notifications (id, user_id, type, title, body, href, data) VALUES ($1,$2,$3,$4,$5,$6,'{}'::jsonb)",
      [newId("ntf"), rendered.userId, rendered.type, rendered.title, rendered.body, rendered.href ?? null],
    );
    if (rendered.email) {
      await db.query(
        "INSERT INTO notifications.email_outbox (id, to_email, subject, body, template, provider, status) " +
          "VALUES ($1,$2,$3,$4,$5,'mock','queued')",
        [newId("eml"), rendered.email.to ?? "unknown@local", rendered.email.subject, rendered.email.body, rendered.type],
      );
    }
  }

  const service = await createService({
    name: "notifications",
    version: "1.0.0",
    port: PORT,
    description: "In-app notifications, email outbox and per-user delivery preferences.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: Object.fromEntries(
          ["user.registered", "job.alert.matched", "application.submitted", "application.shortlisted", "application.rejected",
           "interview.scheduled", "offer.created", "offer.accepted", "employer.verified",
           "student.career_passport.created"]
            .map((type) => [type, async (evt: any) => {
              const rendered = render({ type: evt.type, payload: evt.payload });
              if (rendered) await deliver(rendered);
            }]),
        ),
      });

      app.get("/v1/notifications", {
        schema: { tags: ["notifications"], summary: "My notifications" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const limit = Math.min(Number((req.query as any).limit) || 50, 100);
          const rows = await db.query(
            "SELECT id, type, title, body, href, read_at, created_at FROM notifications.notifications " +
              "WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2", [principal.userId, limit],
          );
          return { notifications: rows };
        },
      });

      app.get("/v1/notifications/unread-count", {
        schema: { tags: ["notifications"], summary: "Unread notification count" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM notifications.notifications WHERE user_id = $1 AND read_at IS NULL", [principal.userId],
          );
          return { unread: rows[0]?.n ?? 0 };
        },
      });

      app.post("/v1/notifications/:id/read", {
        schema: { tags: ["notifications"], summary: "Mark a notification read" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          const rows = await db.query<{ user_id: string }>("SELECT user_id FROM notifications.notifications WHERE id = $1", [id]);
          if (!rows[0]) throw notFound("Notification not found");
          if (rows[0].user_id !== principal.userId) throw forbidden("Not your notification");
          await db.query("UPDATE notifications.notifications SET read_at = now() WHERE id = $1", [id]);
          return { ok: true };
        },
      });

      app.post("/v1/notifications/read-all", {
        schema: { tags: ["notifications"], summary: "Mark all notifications read" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query("UPDATE notifications.notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [principal.userId]);
          return { ok: true };
        },
      });

      app.get("/v1/notifications/preferences", {
        schema: { tags: ["notifications"], summary: "My notification preferences" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query("SELECT email, in_app, digest_frequency FROM notifications.preferences WHERE user_id = $1", [principal.userId]);
          return { preferences: rows[0] ?? { email: true, in_app: true, digest_frequency: "weekly" } };
        },
      });

      app.put("/v1/notifications/preferences", {
        schema: { tags: ["notifications"], summary: "Save notification preferences" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            email: z.boolean().default(true),
            inApp: z.boolean().default(true),
            digestFrequency: z.enum(["off", "daily", "weekly", "monthly"]).default("weekly"),
          }), req.body);
          await db.query(
            "INSERT INTO notifications.preferences (user_id, email, in_app, digest_frequency) VALUES ($1,$2,$3,$4) " +
              "ON CONFLICT (user_id) DO UPDATE SET email = $2, in_app = $3, digest_frequency = $4, updated_at = now()",
            [principal.userId, input.email, input.inApp, input.digestFrequency],
          );
          return { ok: true };
        },
      });

      app.get("/v1/notifications/outbox", {
        schema: { tags: ["notifications"], summary: "Email delivery ledger (support & audit)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          if (!principal.permissions.includes("support.manage") && !principal.permissions.includes("*")) throw forbidden("Not permitted");
          const rows = await db.query(
            "SELECT id, to_email, subject, template, provider, status, created_at FROM notifications.email_outbox ORDER BY created_at DESC LIMIT 50",
          );
          return { outbox: rows };
        },
      });
    },
  });
  service.app.log.info("notifications ready");
}

main().catch((err) => { log.error({ err }, "notifications failed to start"); process.exit(1); });
