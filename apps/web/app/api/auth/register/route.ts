import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function POST(request: Request) {
  const body = await request.json();
  const res = await fetch(GATEWAY + "/api/v1/auth/register", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) return NextResponse.json(data, { status: res.status });

  const store = await cookies();
  const secure = process.env.NODE_ENV === "production";
  store.set("dexxa_at", data.tokens.accessToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 900 });
  store.set("dexxa_rt", data.tokens.refreshToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 30 });
  return NextResponse.json({ user: data.user });
}
