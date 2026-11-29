import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  createDatabase, createService, loadDotEnv, optionalEnv, runMigrations, envInt, createLogger,
} from "@dexxa/kernel";
import { registerBusRoutes } from "./routes.ts";
import { loadSubscribers } from "./subscribers.ts";
import { startDeliveryWorker } from "./delivery.ts";

loadDotEnv();
const log = createLogger("bus");
const PORT = envInt("BUS_PORT", 4011);
const secret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
const internalSecret = secret;
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");

async function main() {
  const db = await createDatabase({ service: "bus", schema: {}, dataDir: path.resolve("var/data/bus") });
  await runMigrations(db, migrationsDir, "bus");
  const subscribers = loadSubscribers();
  for (const sub of subscribers) {
    await db.query(
      "INSERT INTO bus.subscribers (name, url, event_patterns) VALUES ($1,$2,$3) " +
        "ON CONFLICT (name) DO UPDATE SET url = $2, event_patterns = $3, active = true",
      [sub.name, sub.url, sub.events],
    );
  }
  const worker = startDeliveryWorker({ db, secret });

  const service = await createService({
    name: "bus",
    version: "1.0.0",
    port: PORT,
    description: "Reliable domain-event relay: transactional outbox ingestion, signed delivery, retries and dead letters.",
    register: async (app) => {
      app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
        done(null, body);
      });
      await registerBusRoutes(app, { db, secret, internalSecret });
    },
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => {
      worker.stop();
      await db.close();
    },
  });
  service.app.log.info("bus ready");
}

main().catch((err) => {
  log.error({ err }, "bus failed to start");
  process.exit(1);
});
