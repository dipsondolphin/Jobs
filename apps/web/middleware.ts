import { NextResponse, type NextRequest } from "next/server";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
const AT = "dexxa_at";
const RT = "dexxa_rt";

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|woff2)).*)"] };

function expiry(token: string): number {
  try {
    const payload = token.split(".")[1];
    if (!payload) return 0;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(normalized));
    return typeof json.exp === "number" ? json.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export async function middleware(request: NextRequest) {
  const access = request.cookies.get(AT)?.value;
  const refresh = request.cookies.get(RT)?.value;
  if (access && expiry(access) > Date.now() + 5000) return NextResponse.next();
  if (!refresh) return NextResponse.next();

  try {
    const res = await fetch(GATEWAY + "/api/v1/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: refresh }),
    });
    if (!res.ok) {
      const cleared = NextResponse.next();
      cleared.cookies.delete(AT);
      cleared.cookies.delete(RT);
      return cleared;
    }
    const data = await res.json();
    const next = NextResponse.next();
    const secure = process.env.NODE_ENV === "production";
    next.cookies.set(AT, data.tokens.accessToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 900 });
    next.cookies.set(RT, data.tokens.refreshToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 2_592_000 });
    return next;
  } catch {
    return NextResponse.next();
  }
}
