import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

function secret(): string | null {
  if (process.env.EVENT_SIGNING_SECRET) return process.env.EVENT_SIGNING_SECRET;
  const candidates = [
    path.resolve(process.cwd(), "var/dev-secret"),
    path.resolve(process.cwd(), "../../var/dev-secret"),
    path.resolve(process.cwd(), "../../../var/dev-secret"),
  ];
  for (const candidate of candidates) {
    try { if (existsSync(candidate)) return readFileSync(candidate, "utf8").trim(); } catch { /* ignore */ }
  }
  return null;
}

export async function POST(request: Request) {
  const sandboxAllowed = process.env.NODE_ENV !== "production" || process.env.ALLOW_SANDBOX_PAYMENTS === "true";
  if (!sandboxAllowed) return NextResponse.json({ code: "sandbox_disabled", detail: "Sandbox payments are disabled in production" }, { status: 403 });
  const key = secret();
  if (!key) return NextResponse.json({ code: "sandbox_unconfigured" }, { status: 501 });
  const { reference } = await request.json().catch(() => ({}));
  if (typeof reference !== "string" || reference.length < 4) return NextResponse.json({ code: "invalid_reference" }, { status: 400 });

  const payload = JSON.stringify({ id: "sandbox_" + reference, type: "charge.success", data: { reference } });
  const signature = createHmac("sha256", key).update(payload).digest("hex");
  const res = await fetch(GATEWAY + "/api/v1/billing/webhooks/mock", {
    method: "POST",
    headers: { "content-type": "application/json", "x-mock-signature": signature },
    body: payload,
  });
  const data = await res.json().catch(() => ({}));
  return NextResponse.json(data, { status: res.status });
}
