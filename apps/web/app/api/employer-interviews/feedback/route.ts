import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const res = await fetch(GATEWAY + "/api/v1/interviews/" + body.interviewId + "/feedback", {
    method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" },
    body: JSON.stringify({ rating: body.rating, strengths: body.strengths, concerns: body.concerns, recommendation: body.recommendation }),
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
