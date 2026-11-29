import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

async function token() { const session = await getSession(); return session?.token ?? null; }

export async function GET(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const bearer = await token();
  if (!bearer) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const { jobId } = await params;
  const res = await fetch(GATEWAY + "/api/v1/applications/drafts/" + jobId, { headers: { authorization: "Bearer " + bearer } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}

export async function PUT(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const bearer = await token();
  if (!bearer) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const { jobId } = await params;
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/applications/drafts/" + jobId, {
    method: "PUT", headers: { authorization: "Bearer " + bearer, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const bearer = await token();
  if (!bearer) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const { jobId } = await params;
  const res = await fetch(GATEWAY + "/api/v1/applications/drafts/" + jobId, { method: "DELETE", headers: { authorization: "Bearer " + bearer } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
