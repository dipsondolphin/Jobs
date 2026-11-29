import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ rules: [] }, { status: 401 });
  const country = new URL(request.url).searchParams.get("country") ?? "NG";
  const res = await fetch(GATEWAY + "/api/v1/billing/pricing-rules?country=" + country, { headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  let target = "/pricing-rules";
  let payload = body.rule;
  if (body.action === "decision") { target = "/pricing-rules/" + body.id + "/decision"; payload = { approved: body.approved }; }
  if (body.action === "rollback") { target = "/pricing-rules/" + body.id + "/rollback"; payload = {}; }
  const res = await fetch(GATEWAY + "/api/v1/billing" + target, { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(payload) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
