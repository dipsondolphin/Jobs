import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const target = body.action === "approve" ? "/admin/content/posts/" + body.id + "/approve" : body.action === "publish" ? "/admin/content/posts/" + body.id + "/publish" : "/admin/content/posts";
  const payload = body.action === "approve" ? {} : body.action === "publish" ? { publish: body.publish } : body.post;
  const res = await fetch(GATEWAY + "/api/v1" + target, { method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(payload) });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
