import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const target = body.action === "check" ? "/verification/domain/check" : "/verification/domain/start";
  const res = await fetch(GATEWAY + "/api/v1/employers/" + body.orgId + target, {
    method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" },
    body: body.action === "check" ? undefined : JSON.stringify({ domain: body.domain }),
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
