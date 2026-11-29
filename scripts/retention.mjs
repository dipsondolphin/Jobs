import { loadDotEnv } from "../packages/kernel/src/config.ts";

loadDotEnv();
const gateway = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
const email = process.env.RETENTION_ADMIN_EMAIL;
const password = process.env.RETENTION_ADMIN_PASSWORD;
if (!email || !password) {
  console.error("Set RETENTION_ADMIN_EMAIL and RETENTION_ADMIN_PASSWORD");
  process.exit(1);
}
const login = await fetch(gateway + "/api/v1/auth/login", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
});
if (!login.ok) {
  console.error("Retention login failed", login.status);
  process.exit(1);
}
const { tokens } = await login.json();
const run = await fetch(gateway + "/api/v1/admin/retention/run", { method: "POST", headers: { authorization: "Bearer " + tokens.accessToken } });
console.log(run.status, await run.text());
if (!run.ok) process.exit(1);
