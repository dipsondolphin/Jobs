import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ units: [] }, { status: 401 });
  const orgId = new URL(request.url).searchParams.get("orgId") ?? "";
  const res = await fetch(GATEWAY + "/api/v1/employers/" + orgId + "/units", { headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/employers/" + body.orgId + "/units", { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify({ name: body.name, kind: body.kind }) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const res = await fetch(GATEWAY + "/api/v1/employers/" + params.get("orgId") + "/units/" + params.get("unitId"), { method: "DELETE", headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
