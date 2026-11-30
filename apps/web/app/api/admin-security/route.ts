import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const targets: Record<string, string> = { "incident-ack": "/admin/incidents/", "incident-resolve": "/admin/incidents/", "dsar-complete": "/admin/dsar/" };
  const suffix: Record<string, string> = { "incident-ack": "/ack", "incident-resolve": "/resolve", "dsar-complete": "/complete" };
  if (!body.id || !targets[body.action]) return NextResponse.json({ code: "invalid" }, { status: 400 });
  const res = await fetch(GATEWAY + "/api/v1" + targets[body.action] + body.id + suffix[body.action], { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: "{}" });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
