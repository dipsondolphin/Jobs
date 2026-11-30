import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { cookies } from "next/headers";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const ad = (await cookies()).get("dexxa_ad")?.value;
  const res = await fetch(GATEWAY + "/api/v1/applications", {
    method: "POST",
    headers: { authorization: "Bearer " + session.token, "content-type": "application/json" },
    body: JSON.stringify({ ...body, consent: true, source: ad ?? body.source }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 201 && body.jobId) {
    await fetch(GATEWAY + "/api/v1/applications/drafts/" + body.jobId, { method: "DELETE", headers: { authorization: "Bearer " + session.token } }).catch(() => undefined);
  }
  return NextResponse.json(data, { status: res.status });
}
