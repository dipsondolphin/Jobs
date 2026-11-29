import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function GET() {
  const token = (await cookies()).get("dexxa_at")?.value;
  if (!token) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/referrals/qr.svg", { headers: { authorization: "Bearer " + token }, cache: "no-store" });
  if (!res.ok) return NextResponse.json({ code: "qr_failed" }, { status: res.status });
  return new NextResponse(await res.text(), { headers: { "content-type": "image/svg+xml", "cache-control": "private, max-age=300" } });
}
