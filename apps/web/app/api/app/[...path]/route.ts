import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const { path: segments } = await context.params;
  const url = new URL(request.url);
  const target = GATEWAY + "/api/v1/applications/" + segments.join("/") + (url.search || "");
  const init: RequestInit = { method: request.method, headers: { authorization: "Bearer " + session.token } };
  if (request.method !== "GET" && request.method !== "DELETE") {
    init.headers = { ...init.headers, "content-type": "application/json" };
    init.body = await request.text();
  }
  const res = await fetch(target, init);
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
