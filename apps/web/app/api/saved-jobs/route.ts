import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ jobIds: [] }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/candidates/me/saved-jobs", { headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/candidates/me/saved-jobs", {
    method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}

export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const jobId = new URL(request.url).searchParams.get("jobId") ?? "";
  const res = await fetch(GATEWAY + "/api/v1/candidates/me/saved-jobs/" + jobId, { method: "DELETE", headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
