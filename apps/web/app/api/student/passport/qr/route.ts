import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/career/passport/qr.svg", { headers: { authorization: "Bearer " + session.token } });
  return new NextResponse(await res.text(), { status: res.status, headers: { "content-type": "image/svg+xml" } });
}
