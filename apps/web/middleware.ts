import { NextResponse, type NextRequest } from "next/server";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
const AT = "dexxa_at";
const RT = "dexxa_rt";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const GEO_COUNTRIES = new Set(["NG", "GH", "KE", "ZA", "GB", "US"]);
const BOT_UA = /(googlebot|bingbot|slurp|duckduckbot|baiduspider|yandex|facebookexternalhit|twitterbot|linkedinbot|applebot)/i;

function countryFromHeaders(request: NextRequest): string {
  const raw = request.headers.get("cf-ipcountry") ?? request.headers.get("x-vercel-ip-country") ?? request.headers.get("x-country-code") ?? "";
  return raw.toUpperCase();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|woff2)).*)"] };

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

function harden<T extends NextResponse>(response: T, allowFraming = false): T {
  response.headers.set("x-content-type-options", "nosniff");
  if (!allowFraming) response.headers.set("x-frame-options", "DENY");
  response.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  response.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  response.headers.set("cross-origin-opener-policy", "same-origin");
  if (process.env.NODE_ENV === "production") {
    response.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains; preload");
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const embeddable = pathname.startsWith("/embed/");

  // Geo-aware entry: send first-time visitors to their country homepage.
  // Crawlers and explicit opt-outs are never redirected, so SEO stays stable.
  if (pathname === "/" && request.method === "GET") {
    const agent = request.headers.get("user-agent") ?? "";
    const optedOut = request.cookies.get("dexxa_country_choice")?.value === "global";
    const stay = request.nextUrl.searchParams.has("stay");
    const country = countryFromHeaders(request);
    if (!BOT_UA.test(agent) && !optedOut && !stay && country && GEO_COUNTRIES.has(country)) {
      const url = request.nextUrl.clone();
      url.pathname = "/country/" + country.toLowerCase();
      url.search = "";
      const redirect = NextResponse.redirect(url, 307);
      redirect.headers.set("vary", "CF-IPCountry, X-Vercel-IP-Country, Accept-Language");
      redirect.cookies.set("dexxa_geo", country, { path: "/", maxAge: 2_592_000, sameSite: "lax" });
      return harden(redirect);
    }
  }

  // CSRF: mutating same-origin BFF requests must not originate from another host.
  if (MUTATING.has(request.method) && pathname.startsWith("/api/")) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) {
          return harden(NextResponse.json({ code: "csrf_origin_mismatch", detail: "Cross-origin request blocked" }, { status: 403 }));
        }
      } catch {
        return harden(NextResponse.json({ code: "csrf_origin_mismatch" }, { status: 403 }));
      }
    }
    return harden(NextResponse.next(), embeddable);
  }

  const access = request.cookies.get(AT)?.value;
  const refresh = request.cookies.get(RT)?.value;
  if (access && expiry(access) > Date.now() + 5000) return harden(NextResponse.next());
  if (!refresh) return harden(NextResponse.next());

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
      return harden(cleared);
    }
    const data = await res.json();
    const next = NextResponse.next();
    const secure = process.env.NODE_ENV === "production";
    next.cookies.set(AT, data.tokens.accessToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 900 });
    next.cookies.set(RT, data.tokens.refreshToken, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 2_592_000 });
    return harden(next);
  } catch {
    return harden(NextResponse.next());
  }
}
