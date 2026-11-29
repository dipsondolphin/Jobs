import { NextResponse } from "next/server";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await fetch(GATEWAY + "/api/v1/jobs/" + id, { next: { revalidate: 30 } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
