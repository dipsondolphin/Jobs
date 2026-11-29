import { NextResponse } from "next/server";
import { cookies } from "next/headers";
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const store = await cookies();
  if (body.country) store.set("dexxa_country", String(body.country).toUpperCase().slice(0, 2), { path: "/", maxAge: 31536000, sameSite: "lax" });
  if (body.currency) store.set("dexxa_currency", String(body.currency).toUpperCase().slice(0, 3), { path: "/", maxAge: 31536000, sameSite: "lax" });
  return NextResponse.json({ saved: true });
}
