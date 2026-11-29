import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ documents: [] }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/candidates/me", { headers: { authorization: "Bearer " + session.token } });
  const data = await res.json().catch(() => ({}));
  return NextResponse.json({ documents: data.documents ?? [] }, { status: res.status });
}
