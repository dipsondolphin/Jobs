import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

async function forward(request: Request, path: string[], body: unknown, authenticated: boolean) {
  const session = await getSession();
  if (authenticated && !session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (session) headers.authorization = "Bearer " + session.token;
  const res = await fetch(GATEWAY + "/api/v1/auth/passkeys/" + path.join("/"), {
    method: request.method === "GET" ? "GET" : "POST", headers,
    body: request.method === "GET" ? undefined : JSON.stringify(body),
  });
  return { res };
}

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ passkeys: [] }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/auth/passkeys", { headers: { authorization: "Bearer " + session.token } });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}

export async function POST(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const route = segments.join("/");
  const body = await request.json().catch(() => ({}));
  if (route === "login/verify") {
    const res = await fetch(GATEWAY + "/api/v1/auth/passkeys/login/verify", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return NextResponse.json(data, { status: res.status });
    const store = await cookies();
    const secure = process.env.NODE_ENV === "production";
    store.set("dexxa_at", data.tokens.accessToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 900 });
    store.set("dexxa_rt", data.tokens.refreshToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 30 });
    return NextResponse.json({ ok: true });
  }
  if (route === "login/options") {
    const res = await fetch(GATEWAY + "/api/v1/auth/passkeys/login/options", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
  }
  if (route === "remove") {
    const session = await getSession();
    if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
    const res = await fetch(GATEWAY + "/api/v1/auth/passkeys/" + String(body.id ?? ""), {
      method: "DELETE", headers: { authorization: "Bearer " + session.token },
    });
    return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/auth/passkeys/" + route, {
    method: "POST", headers: { authorization: "Bearer " + session.token, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
}
