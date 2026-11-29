import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

/**
 * Authenticated action proxy. Browser mutations never see the access token:
 * it lives in an httpOnly cookie and is attached server-side here.
 */
export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const store = await cookies();
  let token = store.get("dexxa_at")?.value;
  if (!token) token = (await refreshToken()) ?? undefined;
  if (!token) return NextResponse.json({ code: "unauthorized", detail: "Sign in to continue" }, { status: 401 });

  async function refreshToken(): Promise<string | null> {
  const store = await cookies();
  const rt = store.get("dexxa_rt")?.value;
  if (!rt) return null;
  const res = await fetch(GATEWAY + "/api/v1/auth/refresh", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refreshToken: rt }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const secure = process.env.NODE_ENV === "production";
  store.set("dexxa_at", data.tokens.accessToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 900 });
  store.set("dexxa_rt", data.tokens.refreshToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 2_592_000 });
  return data.tokens.accessToken as string;
}

  const target = "/" + path.join("/");
  const body = await request.text();
  const method = request.headers.get("x-dexxa-method") ?? "POST";

  let res = await fetch(GATEWAY + "/api/v1" + target, {
    method,
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: body || undefined,
  });
  if (res.status === 401) {
    const renewed = await refreshToken();
    if (renewed) {
      token = renewed;
      res = await fetch(GATEWAY + "/api/v1" + target, {
        method,
        headers: { "content-type": "application/json", authorization: "Bearer " + renewed },
        body: body || undefined,
      });
    }
  }
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { "content-type": "application/json" } });
}
