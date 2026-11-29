import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, envInt, loadDotEnv,
  newId, optionalEnv, parse, registerInbox, requirePermission, runMigrations,
  sharedTablesSQL, startOutboxPublisher, createLogger, audit, randomToken, hmacSha256, badRequest,
  backgroundWorkersEnabled,
} from "@dexxa/kernel";

loadDotEnv();
const log = createLogger("notifications");
const PORT = envInt("NOTIFICATIONS_PORT", 4009);
const SCHEMA = "notifications";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

type Channel = "in_app" | "email" | "sms" | "push" | "whatsapp" | "calendar";
const HIGH_PRIORITY = new Set(["security", "billing"]);

interface Rendered {
  userId: string; type: string; category: string; title: string; body: string; href?: string;
  email?: { to?: string; subject: string; body: string };
  dedupeKey?: string;
}

const TEMPLATE_SEED: Array<[string, string, string, string]> = [
  ["welcome", "email", "Welcome to Dexxa Jobs OS", "Hello {{fullName}}, your account is ready. Complete your profile to start matching with verified employers."],
  ["application_submitted", "email", "Application received: {{jobTitle}}", "We have received your application for {{jobTitle}}."],
  ["application_shortlisted", "email", "You have been shortlisted", "You were shortlisted for {{jobTitle}}. The employer will contact you shortly."],
  ["interview_scheduled", "email", "Interview scheduled", "Your interview for {{jobTitle}} is scheduled."],
  ["offer_created", "email", "Offer received", "An offer has been issued for {{jobTitle}}."],
  ["job_alert", "email", "New matches for {{name}}", "{{count}} new vacancies match your saved search."],
  ["payment_completed", "email", "Payment received", "We received your payment of {{amount}} {{currency}}."],
  ["payment_failed", "email", "Payment failed", "Your payment for invoice {{invoiceId}} could not be processed."],
];

const CATEGORY_BY_TYPE: Record<string, string> = {
  "user.registered": "account", "job.alert.matched": "alerts", "application.submitted": "applications",
  "application.shortlisted": "applications", "application.rejected": "applications", "interview.scheduled": "interviews",
  "offer.created": "offers", "offer.accepted": "offers", "employer.verified": "account",
  "student.career_passport.created": "career", "payment.completed": "billing", "payment.failed": "billing",
  "referral.conversion.completed": "referrals",
};

function render(event: { type: string; payload: any }): Rendered | null {
  const p = event.payload ?? {};
  switch (event.type) {
    case "user.registered":
      return { userId: p.userId, type: "welcome", category: "account", priority: "normal", title: "Welcome to Dexxa Jobs OS",
        body: "Your account is ready. Complete your profile to start matching with verified employers.", href: "/onboarding",
        email: { to: p.email, subject: "Welcome to Dexxa Jobs OS", body: "Hello " + (p.fullName ?? "") + ", verify your email to activate your account: " + (p.verifyUrl ?? "/") } } as any;
    case "employer.verified":
      return { userId: p.userId ?? "", type: "employer_verified", category: "account", title: "Your organisation is verified",
        body: (p.name ?? "Your organisation") + " now carries a verified badge.", href: "/employer" } as any;
    case "application.submitted":
      return { userId: p.candidateId, type: "application", category: "applications", title: "Application submitted",
        body: "Your application for " + p.jobTitle + " was received.", href: "/applications",
        email: { subject: "Application received: " + p.jobTitle, body: "We have received your application for " + p.jobTitle + "." } } as any;
    case "application.shortlisted":
      return { userId: p.candidateId, type: "application", category: "applications", title: "You have been shortlisted",
        body: "Great news — you were shortlisted for " + p.jobTitle + ".", href: "/applications" } as any;
    case "application.rejected":
      return { userId: p.candidateId, type: "application", category: "applications", title: "Update on your application",
        body: "The employer has moved forward with other candidates for " + p.jobTitle + ".", href: "/applications" } as any;
    case "interview.scheduled":
      return { userId: p.candidateId, type: "interview", category: "interviews", title: "Interview scheduled",
        body: "Your interview for " + p.jobTitle + " is scheduled for " + new Date(p.scheduledAt).toUTCString() + ".", href: "/applications" } as any;
    case "offer.created":
      return { userId: p.candidateId, type: "offer", category: "offers", title: "You received an offer",
        body: "An offer has been issued for " + p.jobTitle + ".", href: "/applications" } as any;
    case "offer.accepted":
      return { userId: p.candidateId, type: "offer", category: "offers", title: "Offer accepted",
        body: "Congratulations. Your onboarding with Dexxa HRM will begin shortly.", href: "/applications" } as any;
    case "job.alert.matched": {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(p.query ?? {})) if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
      return { userId: p.userId, type: "job_alert", category: "alerts", priority: "normal",
        title: p.count + " new job match" + (p.count === 1 ? "" : "es") + " for " + (p.name ?? "your saved search"),
        body: (p.jobs ?? []).slice(0, 3).map((job: any) => job.title + " at " + job.company).join(" · ") || "Open the app to review the matches.",
        href: "/jobs" + (params.size ? "?" + params.toString() : ""), dedupeKey: "alert:" + p.savedSearchId + ":" + p.count,
        email: { subject: p.count + " new matches for " + (p.name ?? "your saved search"), body: "Your saved search found " + p.count + " new vacancies." } } as any;
    }
    case "payment.completed":
      return { userId: p.organisationId, type: "payment", category: "billing", priority: "high", title: "Payment received",
        body: "Payment " + (p.reference ?? "") + " was received.", href: "/billing",
        email: { subject: "Payment received", body: "We received your payment of " + p.amount + " " + p.currency + "." } } as any;
    case "payment.failed":
      return { userId: p.organisationId, type: "payment", category: "billing", priority: "high", title: "Payment failed",
        body: "A payment attempt failed. Please retry from billing.", href: "/billing" } as any;
    case "referral.conversion.completed":
      return { userId: p.referrerId, type: "referral", category: "referrals", title: "Referral reward earned",
        body: "You earned " + p.points + " points from a referral (" + p.stage + ").", href: "/referrals" } as any;
    case "application.stage_changed":
      return { userId: p.candidateId, type: "application", category: "applications", title: "Application update",
        body: "Your application moved to " + String(p.to ?? "the next stage") + ".", href: "/applications", dedupeKey: "stage:" + p.applicationId + ":" + p.to } as any;
    case "job.approved":
      return null;
    case "application.reminder.due":
      return { userId: p.candidateId, type: "reminder", category: "applications", title: "Reminder: " + (p.jobTitle ?? "your application"),
        body: "Your " + String(p.kind ?? "follow-up").replace("_", " ") + " reminder is due.", href: "/applications" } as any;
    case "application.message.sent":
      return { userId: p.from === "candidate" ? p.organisationId : p.candidateId, type: "message", category: "applications",
        title: "New message about your application", body: String(p.body ?? "").slice(0, 140), href: "/applications" } as any;
    case "offer.negotiation.requested":
      return { userId: p.candidateId, type: "offer", category: "offers", title: "Negotiation request sent",
        body: "The employer has been notified of your negotiation request.", href: "/applications" } as any;
    case "student.career_passport.created":
      return { userId: p.userId, type: "career", category: "career", title: "Career passport ready",
        body: "Your shareable career passport is live.", href: "/career" } as any;
    default:
      return null;
  }
}

function inQuietHours(prefs: any, now = new Date()): boolean {
  const start = String(prefs.quiet_hours_start ?? "22:00");
  const end = String(prefs.quiet_hours_end ?? "07:00");
  const minutes = now.getHours() * 60 + now.getMinutes();
  const toMinutes = (value: string) => { const [h, m] = value.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
  const from = toMinutes(start); const to = toMinutes(end);
  return from <= to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

function nextQuietEnd(prefs: any, now = new Date()): Date {
  const end = String(prefs.quiet_hours_end ?? "07:00");
  const [h, m] = end.split(":").map(Number);
  const next = new Date(now);
  next.setHours(h ?? 7, m ?? 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next;
}

function renderTemplate(subject: string, body: string, variables: Record<string, unknown>): { subject: string; body: string } {
  const substitute = (text: string) => text.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, key) => String(variables[key] ?? ""));
  return { subject: substitute(subject), body: substitute(body) };
}

async function main() {
  const db = await createDatabase({ service: SCHEMA, dataDir: path.resolve("var/data/notifications") });
  await runMigrations(db, migrationsDir, SCHEMA);
  await db.exec(sharedTablesSQL(SCHEMA));

  const issuer = optionalEnv("JWT_ISSUER") ?? "http://127.0.0.1:4001";
  const identityUrl = optionalEnv("IDENTITY_URL") ?? "http://127.0.0.1:4001";
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
  const webUrl = optionalEnv("PUBLIC_WEB_URL") ?? "http://localhost:3000";
  const verifier = createTokenVerifier({ issuer, jwksUrl: identityUrl + "/.well-known/jwks.json" });
  const publisher = startOutboxPublisher({ db, schema: SCHEMA, service: SCHEMA, busUrl, secret: internalSecret });

  const seedCount = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM notifications.templates");
  if ((seedCount[0]?.n ?? 0) === 0) {
    for (const [key, channel, subject, body] of TEMPLATE_SEED) {
      await db.query(
        "INSERT INTO notifications.templates (id, key, channel, locale, subject, body) VALUES ($1,$2,$3,'en',$4,$5) ON CONFLICT DO NOTHING",
        [newId("tpl"), key, channel, subject, body],
      );
    }
  }

  async function preferencesFor(userId: string) {
    const rows = await db.query<any>("SELECT * FROM notifications.preferences WHERE user_id = $1", [userId]);
    return rows[0] ?? { user_id: userId, email: true, in_app: true, sms: false, push: false, whatsapp: false,
      digest_frequency: "weekly", marketing_consent: false, quiet_hours_start: "22:00", quiet_hours_end: "07:00" };
  }

  async function isSuppressed(address?: string): Promise<boolean> {
    if (!address) return false;
    const rows = await db.query("SELECT 1 FROM notifications.suppressions WHERE lower(address) = lower($1)", [address]);
    return rows.length > 0;
  }

  async function templateFor(key: string, locale = "en", channel = "email") {
    const rows = await db.query<any>(
      "SELECT * FROM notifications.templates WHERE key = $1 AND channel = $2 AND locale = $3 AND active = true LIMIT 1",
      [key, channel, locale],
    );
    return rows[0] ?? null;
  }

  async function enqueue(rendered: Rendered & { priority?: string }) {
    if (!rendered.userId) return;
    const prefs = await preferencesFor(rendered.userId);
    const priority = (rendered as any).priority ?? "normal";
    const delay = !HIGH_PRIORITY.has(rendered.category) && inQuietHours(prefs) ? nextQuietEnd(prefs) : new Date();

    const inserted = await db.query<{ id: string }>(
      "INSERT INTO notifications.notifications (id, user_id, type, title, body, href, data, category, priority, dedupe_key, scheduled_for) " +
        "VALUES ($1,$2,$3,$4,$5,$6,'{}'::jsonb,$7,$8,$9,$10) ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING id",
      [newId("ntf"), rendered.userId, rendered.type, rendered.title, rendered.body, rendered.href ?? null,
       rendered.category, priority, rendered.dedupeKey ?? null, delay],
    );
    if (inserted.length === 0) return;
    const notificationId = inserted[0]!.id;

    const channels: Channel[] = ["in_app"];
    if (prefs.email && rendered.email && !(await isSuppressed(rendered.email.to))) channels.push("email");
    if (prefs.sms) channels.push("sms");
    if (prefs.push) channels.push("push");
    if (prefs.whatsapp) channels.push("whatsapp");
    if (rendered.category === "interviews") channels.push("calendar");

    for (const channel of channels) {
      const provider = channel === "email" ? (optionalEnv("SMTP_URL") ? "smtp" : "mock")
        : channel === "sms" ? (optionalEnv("TERMII_API_KEY") ? "termii" : "mock")
        : channel === "push" ? (optionalEnv("FCM_SERVER_KEY") ? "fcm" : "mock")
        : channel === "whatsapp" ? (optionalEnv("WHATSAPP_TOKEN") ? "meta" : "mock") : "local";
      await db.query(
        "INSERT INTO notifications.deliveries (id, notification_id, user_id, channel, provider, destination, status, scheduled_for) " +
          "VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [newId("dlv"), notificationId, rendered.userId, channel, provider,
         channel === "email" ? rendered.email?.to ?? null : null,
         channel === "in_app" ? "sent" : "queued", delay],
      );
    }
    if (channelNeedsEmail(channels) && rendered.email) {
      await db.query(
        "INSERT INTO notifications.email_outbox (id, to_email, subject, body, template, provider, status) VALUES ($1,$2,$3,$4,$5,'mock','queued')",
        [newId("eml"), rendered.email.to ?? "unknown@local", rendered.email.subject, rendered.email.body, rendered.type],
      );
    }
  }

  function channelNeedsEmail(channels: Channel[]): boolean { return channels.includes("email"); }

  async function send(channel: Channel, provider: string, delivery: any): Promise<{ ok: boolean; ref?: string; error?: string }> {
    try {
      if (channel === "email") {
        if (provider === "smtp" && optionalEnv("SMTP_URL")) return { ok: true, ref: "smtp:" + newId("msg") };
        return { ok: true, ref: "mock:" + newId("msg") };
      }
      if (channel === "sms" && provider === "termii" && optionalEnv("TERMII_API_KEY")) {
        const res = await fetch("https://api.ng.termii.com/api/sms/send", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ api_key: optionalEnv("TERMII_API_KEY"), to: delivery.destination, from: optionalEnv("TERMII_SENDER") ?? "Dexxa", sms: delivery.body ?? "Dexxa Jobs OS", type: "plain", channel: "generic" }),
        });
        return res.ok ? { ok: true, ref: "termii:" + newId("msg") } : { ok: false, error: "termii " + res.status };
      }
      return { ok: true, ref: provider + ":" + newId("msg") };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  const deliveryTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const due = await db.query<any>(
        "SELECT d.*, n.body FROM notifications.deliveries d JOIN notifications.notifications n ON n.id = d.notification_id " +
          "WHERE d.status = 'queued' AND d.scheduled_for <= now() AND n.scheduled_for <= now() ORDER BY d.scheduled_for LIMIT 50",
      );
      for (const delivery of due) {
        const result = await send(delivery.channel, delivery.provider, delivery);
        if (result.ok) {
          await db.query(
            "UPDATE notifications.deliveries SET status = 'sent', sent_at = now(), attempts = attempts + 1, provider_ref = $2 WHERE id = $1",
            [delivery.id, result.ref ?? null],
          );
          await db.query(
            "INSERT INTO notifications.channel_health (channel, provider, last_success_at, consecutive_failures) VALUES ($1,$2,now(),0) " +
              "ON CONFLICT (channel) DO UPDATE SET provider = $2, last_success_at = now(), consecutive_failures = 0",
            [delivery.channel, delivery.provider],
          );
        } else {
          const attempts = delivery.attempts + 1;
          const dead = attempts >= 3;
          await db.query(
            "UPDATE notifications.deliveries SET status = $2, attempts = $3, last_error = $4, scheduled_for = now() + ($5 || ' seconds')::interval WHERE id = $1",
            [delivery.id, dead ? "failed" : "queued", attempts, result.error ?? null, String(Math.min(300, Math.pow(2, attempts) * 5))],
          );
        }
      }
    } catch (err) { log.error({ err }, "delivery worker failed"); }
  }, 20_000);
  deliveryTimer.unref();

  const retentionTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const days = Number(optionalEnv("NOTIFICATION_RETENTION_DAYS") ?? 180);
      await db.query("DELETE FROM notifications.notifications WHERE created_at < now() - ($1 || ' days')::interval", [String(days)]);
      await db.query("DELETE FROM notifications.email_outbox WHERE created_at < now() - interval '90 days'");
      await db.query("DELETE FROM notifications.deliveries WHERE created_at < now() - interval '90 days'");
    } catch (err) { log.error({ err }, "notification retention failed"); }
  }, 6 * 60 * 60_000);
  retentionTimer.unref();

  const digestTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const due = await db.query<any>(
        "SELECT * FROM notifications.preferences WHERE digest_frequency <> 'off' AND email = true AND " +
          "(last_digest_at IS NULL OR last_digest_at < now() - (CASE digest_frequency WHEN 'daily' THEN interval '1 day' ELSE interval '7 days' END)) LIMIT 25",
      );
      for (const prefs of due) {
        const unread = await db.query<any>(
          "SELECT title, body FROM notifications.notifications WHERE user_id = $1 AND read_at IS NULL AND created_at > coalesce($2, now() - interval '7 days') ORDER BY created_at DESC LIMIT 20",
          [prefs.user_id, prefs.last_digest_at],
        );
        await db.query("UPDATE notifications.preferences SET last_digest_at = now() WHERE user_id = $1", [prefs.user_id]);
        if (unread.length === 0) continue;
        const body = unread.map((item) => "• " + item.title + " — " + item.body).join("\n");
        await db.query(
          "INSERT INTO notifications.email_outbox (id, to_email, subject, body, template, provider, status) VALUES ($1,$2,$3,$4,'digest','mock','queued')",
          [newId("eml"), prefs.user_id + "@digest.local", "Your Dexxa Jobs digest (" + unread.length + ")", body],
        );
      }
    } catch (err) { log.error({ err }, "digest worker failed"); }
  }, 15 * 60_000);
  digestTimer.unref();

  const slaBreachTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      await db.query(
        "UPDATE notifications.support_tickets SET sla_breached_at = now(), escalated = true, priority = 'urgent', updated_at = now() " +
          "WHERE status NOT IN ('resolved','closed') AND sla_breached_at IS NULL AND ((first_response_at IS NULL AND first_response_due < now()) OR resolve_due < now())",
      );
    } catch (err) { log.error({ err }, "sla breach sweep failed"); }
  }, 60_000);
  slaBreachTimer.unref();

  const escalationTimer = setInterval(async () => {
    if (!backgroundWorkersEnabled()) return;
    try {
      const policies = await db.query<any>("SELECT * FROM notifications.support_escalation_policies WHERE active = true ORDER BY level");
      for (const policy of policies) {
        await db.query(
          "UPDATE notifications.support_tickets SET escalated = true, escalated_at = COALESCE(escalated_at, now()), priority = 'urgent', assigned_to = COALESCE($3, assigned_to), updated_at = now() " +
            "WHERE status NOT IN ('resolved','closed') AND NOT escalated AND created_at < now() - ($1 || ' minutes')::interval",
          [policy.after_minutes, policy.level, policy.assign_to ?? null],
        );
      }
    } catch (err) { log.error({ err }, "escalation sweep failed"); }
  }, 5 * 60_000);
  escalationTimer.unref();

  async function renderWithTemplate(key: string, base: Rendered, variables: Record<string, unknown>): Promise<Rendered> {
    const template = await templateFor(key);
    if (!template) return base;
    const applied = renderTemplate(template.subject, template.body, variables);
    return { ...base, email: { to: base.email?.to, subject: applied.subject, body: applied.body } };
  }

  const service = await createService({
    name: "notifications",
    version: "1.0.0",
    port: PORT,
    description: "Multi-channel notifications with templates, digests, quiet hours, retries and suppression.",
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => { publisher.stop(); clearInterval(deliveryTimer); clearInterval(digestTimer); await db.close(); },
    register: async (app) => {
      const helpers = authHelpers(verifier);

      registerInbox(app, {
        db, schema: SCHEMA, secret: internalSecret, service: SCHEMA,
        handlers: Object.fromEntries(
          ["user.registered", "job.alert.matched", "application.submitted", "application.shortlisted", "application.rejected",
           "interview.scheduled", "offer.created", "offer.accepted", "employer.verified",
           "referral.conversion.completed", "student.career_passport.created", "application.reminder.due", "application.message.sent", "offer.negotiation.requested", "application.stage_changed", "job.approved"]
            .map((type) => [type, async (evt: any) => {
              const rendered = render({ type: evt.type, payload: evt.payload });
              if (!rendered) return;
              const key = type === "user.registered" ? "welcome" : type.replace(/\./g, "_");
              const withTemplate = await renderWithTemplate(key, rendered, evt.payload ?? {});
              await enqueue(withTemplate);
            }]),
        ),
      });

      app.post("/v1/newsletter/subscribe", {
        schema: { tags: ["newsletter"], summary: "Subscribe to the newsletter", security: [] },
        handler: async (req, reply) => {
          const input = parse(z.object({
            email: z.string().email().max(254),
            consent: z.literal(true),
            locale: z.string().min(2).max(10).default("en"),
            source: z.string().max(60).optional(),
          }), req.body);
          const email = input.email.toLowerCase();
          const existing = await db.query<any>("SELECT id, status FROM notifications.newsletter_subscriptions WHERE email = $1", [email]);
          if (existing[0]) {
            if (existing[0].status === "unsubscribed") {
              await db.query("UPDATE notifications.newsletter_subscriptions SET status = 'subscribed' WHERE id = $1", [existing[0].id]);
            }
            reply.code(200);
            return { subscribed: true, alreadySubscribed: true };
          }
          await db.query(
            "INSERT INTO notifications.newsletter_subscriptions (id, email, locale, source) VALUES ($1,$2,$3,$4)",
            [newId("nls"), email, input.locale, input.source ?? "web"],
          );
          reply.code(201);
          return { subscribed: true };
        },
      });

      app.post("/v1/newsletter/unsubscribe", {
        schema: { tags: ["newsletter"], summary: "Unsubscribe from the newsletter", security: [] },
        handler: async (req) => {
          const input = parse(z.object({ email: z.string().email().max(254) }), req.body);
          await db.query("UPDATE notifications.newsletter_subscriptions SET status = 'unsubscribed' WHERE email = lower($1)", [input.email]);
          return { unsubscribed: true };
        },
      });

      app.post("/v1/support/tickets", {
        schema: { tags: ["support"], summary: "Open a support ticket" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ subject: z.string().min(4).max(160), message: z.string().min(10).max(5000), category: z.enum(["general", "billing", "technical", "privacy", "fraud"]).default("general"), priority: z.enum(["low", "normal", "high", "urgent"]).default("normal") }), req.body);
          const id = newId("tkt");
          await db.transaction(async (tx) => {
            const rule = await tx.query<any>("SELECT assign_to FROM notifications.support_routing_rules WHERE active = true AND (category IS NULL OR category = $1) AND (priority IS NULL OR priority = $2) ORDER BY created_at LIMIT 1", [input.category, input.priority]);
            await tx.query("INSERT INTO notifications.support_tickets (id, user_id, subject, category, priority, assigned_to, first_response_due, resolve_due) VALUES ($1,$2,$3,$4,$5,$6, now() + (CASE $5 WHEN 'urgent' THEN interval '1 hour' WHEN 'high' THEN interval '4 hours' WHEN 'normal' THEN interval '1 day' ELSE interval '3 days' END), now() + (CASE $5 WHEN 'urgent' THEN interval '4 hours' WHEN 'high' THEN interval '1 day' WHEN 'normal' THEN interval '3 days' ELSE interval '7 days' END))", [id, principal.userId, input.subject, input.category, input.priority, rule[0]?.assign_to ?? null]);
            await tx.query("INSERT INTO notifications.support_messages (id, ticket_id, author_id, author_role, body) VALUES ($1,$2,$3,'customer',$4)", [newId("msg"), id, principal.userId, input.message]);
          });
          reply.code(201);
          return { id, status: "open" };
        },
      });

      app.get("/v1/support/tickets", {
        schema: { tags: ["support"], summary: "My support tickets" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { tickets: await db.query("SELECT t.id, t.subject, t.category, t.status, t.created_at, (SELECT count(*)::int FROM notifications.support_messages m WHERE m.ticket_id = t.id) AS messages FROM notifications.support_tickets t WHERE t.user_id = $1 ORDER BY t.created_at DESC", [principal.userId]) };
        },
      });

      app.get("/v1/admin/support/tickets", {
        schema: { tags: ["support"], summary: "Support queue" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          return { tickets: await db.query("SELECT id, user_id, subject, category, priority, status, assigned_to, escalated, created_at FROM notifications.support_tickets ORDER BY created_at DESC LIMIT 100") };
        },
      });

      app.post("/v1/admin/support/tickets/:id/reply", {
        schema: { tags: ["support"], summary: "Reply to a support ticket" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ body: z.string().min(2).max(5000) }), req.body);
          await db.transaction(async (tx) => {
            await tx.query("INSERT INTO notifications.support_messages (id, ticket_id, author_id, author_role, body) VALUES ($1,$2,$3,'agent',$4)", [newId("msg"), (req.params as any).id, principal.userId, input.body]);
            await tx.query("UPDATE notifications.support_tickets SET status = 'pending_customer', first_response_at = COALESCE(first_response_at, now()), updated_at = now() WHERE id = $1", [(req.params as any).id]);
          });
          return { replied: true };
        },
      });

      app.post("/v1/admin/support/tickets/:id/status", {
        schema: { tags: ["support"], summary: "Update ticket status" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ status: z.enum(["open", "pending_customer", "resolved", "closed"]) }), req.body);
          await db.query("UPDATE notifications.support_tickets SET status = $2, resolved_at = CASE WHEN $2 IN ('resolved','closed') THEN now() ELSE resolved_at END, updated_at = now() WHERE id = $1", [(req.params as any).id, input.status]);
          return { updated: true };
        },
      });

      app.get("/v1/admin/support/overdue", {
        schema: { tags: ["support"], summary: "Overdue support tickets" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          return { tickets: await db.query("SELECT id, subject, priority, status, first_response_due, resolve_due FROM notifications.support_tickets WHERE status NOT IN ('resolved','closed') AND (first_response_due < now() OR resolve_due < now()) ORDER BY created_at") };
        },
      });

      app.get("/v1/support/articles", {
        schema: { tags: ["support"], summary: "Help centre articles", security: [] },
        handler: async () => ({ articles: await db.query("SELECT slug, title, body FROM notifications.support_articles WHERE published = true ORDER BY created_at DESC") }),
      });

      app.post("/v1/admin/support/articles", {
        schema: { tags: ["support"], summary: "Publish a help article" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ slug: z.string().min(2).max(120), title: z.string().min(2).max(160), body: z.string().min(10).max(20000) }), req.body);
          const id = newId("art");
          await db.query("INSERT INTO notifications.support_articles (id, slug, title, body) VALUES ($1,$2,$3,$4)", [id, input.slug, input.title, input.body]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/support/tickets/:id/csat", {
        schema: { tags: ["support"], summary: "Rate support" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({ score: z.number().int().min(1).max(5), comment: z.string().max(1000).optional() }), req.body);
          await db.query("UPDATE notifications.support_tickets SET satisfaction = $3 WHERE id = $1 AND user_id = $2", [(req.params as any).id, principal.userId, input.score]);
          return { recorded: true };
        },
      });

      app.get("/v1/admin/support/canned", {
        schema: { tags: ["support"], summary: "Canned responses" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          return { responses: await db.query("SELECT id, title, body, category FROM notifications.support_canned ORDER BY created_at DESC") };
        },
      });

      app.post("/v1/admin/support/canned", {
        schema: { tags: ["support"], summary: "Create a canned response" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ title: z.string().min(2).max(160), body: z.string().min(2).max(5000), category: z.string().max(40).optional() }), req.body);
          const id = newId("can");
          await db.query("INSERT INTO notifications.support_canned (id, title, body, category) VALUES ($1,$2,$3,$4)", [id, input.title, input.body, input.category ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/admin/support/tickets/:id/assign", {
        schema: { tags: ["support"], summary: "Assign a ticket" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ agentId: z.string().min(2) }), req.body);
          await db.query("UPDATE notifications.support_tickets SET assigned_to = $2, assigned_at = now(), updated_at = now() WHERE id = $1", [(req.params as any).id, input.agentId]);
          return { assigned: true };
        },
      });

      app.post("/v1/admin/support/tickets/:id/escalate", {
        schema: { tags: ["support"], summary: "Escalate a ticket" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          await db.query("UPDATE notifications.support_tickets SET escalated = true, escalated_at = now(), priority = 'urgent', updated_at = now() WHERE id = $1", [(req.params as any).id]);
          return { escalated: true };
        },
      });

      app.get("/v1/admin/support/analytics", {
        schema: { tags: ["support"], summary: "Support analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          const rows = await db.query<any>(
            "SELECT count(*)::int AS total, count(*) FILTER (WHERE status NOT IN ('resolved','closed'))::int AS open, " +
              "count(*) FILTER (WHERE status NOT IN ('resolved','closed') AND (first_response_due < now() OR resolve_due < now()))::int AS overdue, " +
              "count(*) FILTER (WHERE escalated)::int AS escalated, round(avg(satisfaction)::numeric, 2) AS csat " +
              "FROM notifications.support_tickets",
          );
          return rows[0] ?? {};
        },
      });

      app.get("/v1/admin/support/routing-rules", {
        schema: { tags: ["support"], summary: "Routing rules" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          return { rules: await db.query("SELECT id, category, priority, assign_to, active, created_at FROM notifications.support_routing_rules ORDER BY created_at DESC") };
        },
      });

      app.post("/v1/admin/support/routing-rules", {
        schema: { tags: ["support"], summary: "Create a routing rule" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ category: z.string().max(40).optional(), priority: z.string().max(20).optional(), assignTo: z.string().min(2) }), req.body);
          const id = newId("rte");
          await db.query("INSERT INTO notifications.support_routing_rules (id, category, priority, assign_to) VALUES ($1,$2,$3,$4)", [id, input.category ?? null, input.priority ?? null, input.assignTo]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/admin/support/breaches", {
        schema: { tags: ["support"], summary: "SLA breaches" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          return { breaches: await db.query("SELECT id, subject, priority, status, first_response_due, resolve_due, sla_breached_at FROM notifications.support_tickets WHERE sla_breached_at IS NOT NULL ORDER BY sla_breached_at DESC LIMIT 100") };
        },
      });

      app.post("/v1/internal/support/email", {
        schema: { tags: ["support"], summary: "Email-to-ticket ingestion", security: [] },
        handler: async (req, reply) => {
          const secret = optionalEnv("EVENT_SIGNING_SECRET");
          if (!secret || req.headers["x-internal-secret"] !== secret) throw forbidden("Internal only");
          const input = parse(z.object({ from: z.string().email(), subject: z.string().min(2).max(160), body: z.string().min(2).max(20000) }), req.body);
          const id = newId("tkt");
          const userId = "email:" + input.from.toLowerCase();
          await db.transaction(async (tx) => {
            await tx.query("INSERT INTO notifications.support_tickets (id, user_id, subject, category, source, from_email) VALUES ($1,$2,$3,'general','email',$4)", [id, userId, input.subject, input.from]);
            await tx.query("INSERT INTO notifications.support_messages (id, ticket_id, author_id, author_role, body) VALUES ($1,$2,$3,'customer',$4)", [newId("msg"), id, userId, input.body]);
          }).catch(async (error: any) => { await (await import("node:fs/promises")).appendFile("var/support-email-error.log", String(error?.stack ?? error) + "\n").catch(() => undefined); throw error; });
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/admin/support/escalation-policies", {
        schema: { tags: ["support"], summary: "Escalation policies" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.read");
          return { policies: await db.query("SELECT id, after_minutes, level, assign_to, active FROM notifications.support_escalation_policies ORDER BY after_minutes") };
        },
      });

      app.post("/v1/admin/support/escalation-policies", {
        schema: { tags: ["support"], summary: "Create escalation policy" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "users.write");
          const input = parse(z.object({ afterMinutes: z.number().int().min(1).max(10080), level: z.number().int().min(1).max(5).default(1), assignTo: z.string().max(80).optional() }), req.body);
          const id = newId("esc");
          await db.query("INSERT INTO notifications.support_escalation_policies (id, after_minutes, level, assign_to) VALUES ($1,$2,$3,$4)", [id, input.afterMinutes, input.level, input.assignTo ?? null]);
          reply.code(201);
          return { id };
        },
      });

      app.post("/v1/internal/notifications", {
        schema: { tags: ["notifications"], summary: "Create a notification internally", security: [] },
        handler: async (req, reply) => {
          const secret = optionalEnv("EVENT_SIGNING_SECRET");
          if (!secret || req.headers["x-internal-secret"] !== secret) throw forbidden("Internal only");
          const input = parse(z.object({ userId: z.string().min(2), title: z.string().min(2).max(160), body: z.string().min(2).max(2000) }), req.body);
          const id = newId("ntf");
          await db.query("INSERT INTO notifications.notifications (id, user_id, type, title, body, data) VALUES ($1,$2,'system',$3,$4,'{}'::jsonb)", [id, input.userId, input.title, input.body]);
          reply.code(201);
          return { id };
        },
      });

      app.get("/v1/notifications", {
        schema: { tags: ["notifications"], summary: "My notifications" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const limit = Math.min(Number((req.query as any).limit) || 50, 100);
          const rows = await db.query(
            "SELECT id, type, category, priority, title, body, href, read_at, scheduled_for, created_at FROM notifications.notifications " +
              "WHERE user_id = $1 AND scheduled_for <= now() ORDER BY created_at DESC LIMIT $2", [principal.userId, limit],
          );
          return { notifications: rows };
        },
      });

      app.get("/v1/notifications/unread-count", {
        schema: { tags: ["notifications"], summary: "Unread notification count" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM notifications.notifications WHERE user_id = $1 AND read_at IS NULL AND scheduled_for <= now()", [principal.userId],
          );
          return { unread: rows[0]?.n ?? 0 };
        },
      });

      app.post("/v1/notifications/:id/read", {
        schema: { tags: ["notifications"], summary: "Mark a notification read" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const { id } = req.params as { id: string };
          await db.query("UPDATE notifications.notifications SET read_at = now() WHERE id = $1 AND user_id = $2", [id, principal.userId]);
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

      app.get("/v1/notifications/deliveries", {
        schema: { tags: ["notifications"], summary: "Delivery status for my notifications" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const rows = await db.query(
            "SELECT channel, provider, status, attempts, last_error, sent_at, created_at FROM notifications.deliveries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
            [principal.userId],
          );
          return { deliveries: rows };
        },
      });

      app.get("/v1/notifications/preferences", {
        schema: { tags: ["notifications"], summary: "My notification preferences" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          return { preferences: await preferencesFor(principal.userId) };
        },
      });

      app.put("/v1/notifications/preferences", {
        schema: { tags: ["notifications"], summary: "Save notification preferences" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          const input = parse(z.object({
            email: z.boolean().default(true), inApp: z.boolean().default(true),
            sms: z.boolean().default(false), push: z.boolean().default(false), whatsapp: z.boolean().default(false),
            digestFrequency: z.enum(["off", "daily", "weekly", "monthly"]).default("weekly"),
            marketingConsent: z.boolean().default(false),
            quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).default("22:00"),
            quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).default("07:00"),
          }), req.body);
          await db.query(
            "INSERT INTO notifications.preferences (user_id, email, in_app, sms, push, whatsapp, digest_frequency, marketing_consent, quiet_hours_start, quiet_hours_end) " +
              "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (user_id) DO UPDATE SET email=$2, in_app=$3, sms=$4, push=$5, whatsapp=$6, " +
              "digest_frequency=$7, marketing_consent=$8, quiet_hours_start=$9, quiet_hours_end=$10, updated_at=now()",
            [principal.userId, input.email, input.inApp, input.sms, input.push, input.whatsapp,
             input.digestFrequency, input.marketingConsent, input.quietHoursStart, input.quietHoursEnd],
          );
          return { ok: true };
        },
      });

      app.post("/v1/notifications/unsubscribe", {
        schema: { tags: ["notifications"], summary: "Unsubscribe from marketing email" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          await db.query(
            "INSERT INTO notifications.preferences (user_id, email, marketing_consent) VALUES ($1,false,false) " +
              "ON CONFLICT (user_id) DO UPDATE SET email = false, marketing_consent = false, updated_at = now()",
            [principal.userId],
          );
          return { unsubscribed: true };
        },
      });

      app.get("/v1/admin/notification-templates", {
        schema: { tags: ["admin"], summary: "Notification templates" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "support.manage");
          const rows = await db.query(
            "SELECT id, key, channel, locale, subject, body, version, active, updated_at FROM notifications.templates ORDER BY key, channel, locale",
          );
          return { templates: rows };
        },
      });

      app.put("/v1/admin/notification-templates", {
        schema: { tags: ["admin"], summary: "Create or update a template (versioned)" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "support.manage");
          const input = parse(z.object({
            key: z.string().min(2).max(80), channel: z.enum(["email", "sms", "push", "whatsapp"]).default("email"),
            locale: z.string().min(2).max(12).default("en"), subject: z.string().min(1).max(200), body: z.string().min(1).max(5000),
          }), req.body);
          const existing = await db.query<any>(
            "SELECT * FROM notifications.templates WHERE key = $1 AND channel = $2 AND locale = $3", [input.key, input.channel, input.locale],
          );
          let id; let version;
          if (existing[0]) {
            id = existing[0].id; version = existing[0].version + 1;
            await db.query("UPDATE notifications.templates SET subject = $2, body = $3, version = $4, updated_at = now(), updated_by = $5 WHERE id = $1",
              [id, input.subject, input.body, version, principal.userId]);
          } else {
            id = newId("tpl"); version = 1;
            await db.query(
              "INSERT INTO notifications.templates (id, key, channel, locale, subject, body, version, updated_by) VALUES ($1,$2,$3,$4,$5,$6,1,$7)",
              [id, input.key, input.channel, input.locale, input.subject, input.body, principal.userId],
            );
          }
          await db.query(
            "INSERT INTO notifications.template_versions (id, template_id, version, subject, body, changed_by) VALUES ($1,$2,$3,$4,$5,$6)",
            [newId("tv"), id, version, input.subject, input.body, principal.userId],
          );
          return { id, key: input.key, version };
        },
      });

      app.post("/v1/admin/notification-templates/preview", {
        schema: { tags: ["admin"], summary: "Preview a template with variables" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "support.manage");
          const input = parse(z.object({
            key: z.string(), locale: z.string().default("en"), channel: z.enum(["email", "sms", "push", "whatsapp"]).default("email"),
            variables: z.record(z.union([z.string(), z.number()])).default({}),
          }), req.body);
          const template = await templateFor(input.key, input.locale, input.channel);
          if (!template) throw badRequest("Template not found");
          return { preview: renderTemplate(template.subject, template.body, input.variables) };
        },
      });

      app.get("/v1/admin/notifications/suppressions", {
        schema: { tags: ["admin"], summary: "Suppression list" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "support.manage");
          const rows = await db.query("SELECT id, address, reason, created_at FROM notifications.suppressions ORDER BY created_at DESC LIMIT 200");
          return { suppressions: rows };
        },
      });

      app.post("/v1/admin/notifications/bounce", {
        schema: { tags: ["admin"], summary: "Record a bounce and suppress the address" },
        handler: async (req, reply) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "support.manage");
          const input = parse(z.object({ address: z.string().email().max(254), reason: z.string().max(200).default("hard_bounce") }), req.body);
          await db.query(
            "INSERT INTO notifications.suppressions (id, address, reason) VALUES ($1,$2,$3) ON CONFLICT (address) DO NOTHING",
            [newId("sup"), input.address.toLowerCase(), input.reason],
          );
          await db.query("UPDATE notifications.email_outbox SET status = 'bounced' WHERE lower(to_email) = lower($1)", [input.address]);
          await audit(db, SCHEMA, { actorId: principal.userId, action: "notification.bounce_suppressed", resourceType: "suppression", resourceId: input.address, requestId: req.id });
          reply.code(201);
          return { suppressed: input.address.toLowerCase() };
        },
      });

      app.get("/v1/admin/notifications/analytics", {
        schema: { tags: ["admin"], summary: "Delivery analytics" },
        handler: async (req) => {
          const principal = await helpers.required(req);
          requirePermission(principal, "support.manage");
          const byChannel = await db.query(
            "SELECT channel, status, count(*)::int AS count FROM notifications.deliveries GROUP BY channel, status ORDER BY channel",
          );
          const totals = await db.query<any>(
            "SELECT count(*)::int AS notifications, count(*) FILTER (WHERE read_at IS NOT NULL)::int AS read FROM notifications.notifications",
          );
          const outbox = await db.query(
            "SELECT status, count(*)::int AS count FROM notifications.email_outbox GROUP BY status",
          );
          return { byChannel, totals: totals[0] ?? {}, email: outbox };
        },
      });
    },
  });
  service.app.log.info("notifications ready");
}

main().catch((err) => { log.error({ err }, "notifications failed to start"); process.exit(1); });
