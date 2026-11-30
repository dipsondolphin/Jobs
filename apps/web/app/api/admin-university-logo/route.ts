import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (!body.universityId || !body.logoUrl) return NextResponse.json({ code: "invalid" }, { status: 400 });
  const res = await fetch(GATEWAY + "/api/v1/universities/" + body.universityId + "/logo", { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify({ logoUrl: body.logoUrl }) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
