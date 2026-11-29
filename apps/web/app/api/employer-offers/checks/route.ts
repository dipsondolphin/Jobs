import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ checks: [] }, { status: 401 });
  const id = new URL(request.url).searchParams.get("offerId") ?? "";
  const res = await fetch(GATEWAY + "/api/v1/org/offers/" + id + "/checks", { headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/org/offers/" + body.offerId + "/checks", { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify({ kind: body.kind }) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
