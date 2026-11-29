import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  let target = "";
  let payload: any = {};
  if (body.action === "subscribe") { target = "/subscriptions"; payload = { planCode: body.planCode, interval: body.interval ?? "month" }; }
  else if (body.action === "change") { target = "/subscriptions/" + body.id + "/change-plan"; payload = { planCode: body.planCode, interval: body.interval ?? "month", grandfather: Boolean(body.grandfather) }; }
  else if (body.action === "cancel") { target = "/subscriptions/" + body.id + "/cancel"; payload = { atPeriodEnd: true }; }
  else if (body.action === "reactivate") { target = "/subscriptions/" + body.id + "/reactivate"; payload = {}; }
  const res = await fetch(GATEWAY + "/api/v1/billing" + target, { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(payload) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
