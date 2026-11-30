import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (!body.ticketId || !body.action) return NextResponse.json({ code: "invalid" }, { status: 400 });
  const paths: Record<string, string> = { assign: "/assign", escalate: "/escalate", status: "/status", reply: "/reply" };
  const suffix = paths[body.action];
  if (!suffix) return NextResponse.json({ code: "invalid" }, { status: 400 });
  const payload = body.action === "assign" ? { agentId: session.user.id } : body.action === "status" ? { status: body.status } : body.action === "reply" ? { body: body.body } : {};
  const res = await fetch(GATEWAY + "/api/v1/admin/support/tickets/" + body.ticketId + suffix, { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(payload) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
