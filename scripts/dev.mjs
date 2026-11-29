#!/usr/bin/env node
/**
 * Dexxa Jobs OS — supervised multi-process development runner.
 * Each service is an independent OS process. A crash restarts only that service,
 * which is the operational proof of the isolation model described in ARCHITECTURE.md.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SERVICES = [
  { name: "identity", port: 4001, entry: "services/identity/src/main.ts" },
  { name: "employers", port: 4002, entry: "services/employers/src/main.ts" },
  { name: "jobs", port: 4003, entry: "services/jobs/src/main.ts" },
  { name: "search", port: 4004, entry: "services/search/src/main.ts" },
  { name: "candidates", port: 4005, entry: "services/candidates/src/main.ts" },
  { name: "ats", port: 4006, entry: "services/ats/src/main.ts" },
  { name: "universities", port: 4007, entry: "services/universities/src/main.ts" },
  { name: "career", port: 4008, entry: "services/career/src/main.ts" },
  { name: "notifications", port: 4009, entry: "services/notifications/src/main.ts" },
  { name: "billing", port: 4010, entry: "services/billing/src/main.ts" },
  { name: "referrals", port: 4012, entry: "services/referrals/src/main.ts" },
  { name: "salaries", port: 4013, entry: "services/salaries/src/main.ts" },
  { name: "config", port: 4014, entry: "services/config/src/main.ts" },
  { name: "bus", port: 4011, entry: "services/bus/src/main.ts" },
  { name: "gateway", port: 4000, entry: "services/gateway/src/main.ts" },
];

// Each supervisor run gets its own internal credential instead of the well-known dev default.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
const secretDir = path.join(root, "var");
const secretFile = path.join(secretDir, "dev-secret");
if (!existsSync(secretDir)) mkdirSync(secretDir, { recursive: true });
const runSecret = process.env.EVENT_SIGNING_SECRET && process.env.EVENT_SIGNING_SECRET !== "dev-only-secret"
  ? process.env.EVENT_SIGNING_SECRET
  : existsSync(secretFile) ? readFileSync(secretFile, "utf8").trim() : (() => {
      const generated = randomBytes(48).toString("hex");
      writeFileSync(secretFile, generated, { mode: 0o600 });
      return generated;
    })();

const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const selected = only.length ? SERVICES.filter((s) => only.includes(s.name)) : SERVICES;

const COLORS = ["\u001b[35m", "\u001b[36m", "\u001b[32m", "\u001b[33m", "\u001b[34m", "\u001b[91m"];
const RESET = "\u001b[0m";
let shuttingDown = false;
const children = new Map();

function prefix(name, index) {
  const color = COLORS[index % COLORS.length];
  return color + name.padEnd(13) + RESET + " ";
}

function start(service, index) {
  const child = spawn(process.execPath, [service.entry], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV ?? "development",
      EVENT_SIGNING_SECRET: runSecret,
      ENCRYPTION_KEY: process.env.ENCRYPTION_KEY ?? runSecret,
      TRUST_FORWARDED_HEADERS: process.env.TRUST_FORWARDED_HEADERS ?? "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.set(service.name, { child, restarts: 0 });

  const label = prefix(service.name, index);
  const write = (stream, chunk) => {
    for (const line of String(chunk).split("\n")) {
      if (line.trim()) stream.write(label + line + "\n");
    }
  };
  child.stdout.on("data", (c) => write(process.stdout, c));
  child.stderr.on("data", (c) => write(process.stderr, c));

  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    const record = children.get(service.name);
    const restarts = (record?.restarts ?? 0) + 1;
    const delay = Math.min(1000 * restarts, 10000);
    console.log(prefix(service.name, index) + "exit code=" + code + " signal=" + signal + " restarting in " + delay + "ms");
    setTimeout(() => start(service, index), delay);
    children.set(service.name, { child: null, restarts });
  });

  return child;
}

selected.forEach((service, index) => start(service, index));
console.log("Dexxa Jobs OS: " + selected.length + " independent services starting");
console.log("Gateway: http://127.0.0.1:4000/api/v1/  |  Status: http://127.0.0.1:4000/api/v1/status");

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\n[" + signal + "] stopping " + children.size + " services");
  for (const { child } of children.values()) {
    if (child && !child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
