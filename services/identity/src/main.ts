import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  authHelpers, createDatabase, createService, createTokenVerifier, loadDotEnv,
  optionalEnv, runMigrations, startOutboxPublisher, sharedTablesSQL, envInt, createLogger,
} from "@dexxa/kernel";
import { loadSigningKeys } from "./keys.ts";
import { createAuthService } from "./auth-service.ts";
import { registerRoutes } from "./routes.ts";

loadDotEnv();

const PORT = envInt("IDENTITY_PORT", 4001);
const issuer = optionalEnv("JWT_ISSUER") ?? `http://127.0.0.1:${PORT}`;
const accessTtl = envInt("ACCESS_TOKEN_TTL", 900);
const refreshTtl = envInt("REFRESH_TOKEN_TTL", 2_592_000);
const internalSecret = optionalEnv("EVENT_SIGNING_SECRET") ?? "dev-only-secret";
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const log = createLogger("identity");

async function main() {
  const db = await createDatabase({ service: "identity", schema: {}, dataDir: path.resolve("var/data/identity") });
  await runMigrations(db, migrationsDir, "identity");
  await db.exec(sharedTablesSQL("identity"));

  const keys = await loadSigningKeys();
  const auth = createAuthService(db, {
    issuer,
    accessTtlSeconds: accessTtl,
    refreshTtlSeconds: refreshTtl,
    keys,
    devMode: process.env.NODE_ENV !== "production",
    internalSecret,
  });

  const verifier = createTokenVerifier({ issuer, publicKeyPem: keys.publicPem });
  const busUrl = optionalEnv("BUS_URL") ?? "http://127.0.0.1:4011";
  const publisher = startOutboxPublisher({
    db, schema: "identity", service: "identity", busUrl, secret: internalSecret,
  });

  const service = await createService({
    name: "identity",
    version: "1.0.0",
    port: PORT,
    description: "Account lifecycle, authentication, sessions, MFA, tenancy and role assignment.",
    register: async (app) => registerRoutes(app, { auth, db, keys, verifier, internalSecret }),
    checks: [{ name: "database", check: () => db.ping() }],
    onShutdown: async () => {
      publisher.stop();
      await db.close();
    },
  });

  service.app.log.info({ issuer, devMode: process.env.NODE_ENV !== "production" }, "identity ready");
}

main().catch((err) => {
  log.error({ err }, "identity failed to start");
  process.exit(1);
});
