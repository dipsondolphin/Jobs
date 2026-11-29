import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ sessions: [] }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/auth/sessions", { headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const res = await fetch(GATEWAY + "/api/v1/auth/sessions/" + id, { method: "DELETE", headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
