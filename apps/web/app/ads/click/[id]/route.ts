import { NextResponse } from "next/server";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await fetch(GATEWAY + "/api/v1/ads/" + id + "/click", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.jobId) return NextResponse.redirect(new URL("/jobs", process.env.PUBLIC_WEB_URL ?? "http://127.0.0.1:3000"));
  const response = NextResponse.redirect(new URL("/jobs/" + data.jobId, process.env.PUBLIC_WEB_URL ?? "http://127.0.0.1:3000"));
  response.cookies.set("dexxa_ad", id, { path: "/", maxAge: 3600, sameSite: "lax" });
  return response;
}
