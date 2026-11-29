#!/usr/bin/env node
/**
 * Grant a role to an existing account through the identity service.
 * Usage: node scripts/grant-role.mjs <email> [role]   (default: super_admin)
 * Requires EVENT_SIGNING_SECRET (or the development secret file) and network access to identity.
 */
import { readFileSync, existsSync } from "node:fs";

const [email, role = "super_admin"] = process.argv.slice(2);
if (!email) {
  console.error("usage: node scripts/grant-role.mjs <email> [role]");
  process.exit(1);
}

const base = process.env.IDENTITY_URL ?? "http://127.0.0.1:4001";
const secret = process.env.EVENT_SIGNING_SECRET
  ?? (existsSync("var/dev-secret") ? readFileSync("var/dev-secret", "utf8").trim() : "");

if (!secret) {
  console.error("No internal secret available (set EVENT_SIGNING_SECRET).");
  process.exit(1);
}

const res = await fetch(base + "/v1/internal/users/role", {
  method: "POST",
  headers: { "content-type": "application/json", "x-internal-secret": secret },
  body: JSON.stringify({ email: email.toLowerCase(), role }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error("Failed:", res.status, body.detail ?? body.code ?? "");
  process.exit(1);
}
console.log("Granted " + role + " to " + email + " (" + body.userId + "). Sign in again to receive the new claim.");
