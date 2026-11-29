import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const suffix = body.action === "booth" ? "/booths" : body.action === "checkin" ? "/checkin" : "/sessions";
  const payload = body.action === "booth" ? { name: body.name, description: body.description } : body.action === "checkin" ? { userId: body.userId } : { title: body.title, startsAt: body.startsAt };
  const res = await fetch(GATEWAY + "/api/v1/org/events/" + body.eventId + suffix, { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(payload) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
