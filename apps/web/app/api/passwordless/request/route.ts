import { NextResponse } from "next/server";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/auth/passwordless/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: body.email }) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
