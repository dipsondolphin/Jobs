import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET(request: Request) {
  const orgId = new URL(request.url).searchParams.get("orgId") ?? "";
  const res = await fetch(GATEWAY + "/api/v1/employers/" + orgId + "/reviews/config");
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/employers/" + body.orgId + "/reviews/config", {
    method: "PUT", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" },
    body: JSON.stringify({ weights: body.weights, minReviews: body.minReviews }),
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
