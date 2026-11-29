import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const { id } = await params;
  const res = await fetch(GATEWAY + "/api/v1/interviews/" + id + "/ics", { headers: { authorization: "Bearer " + session.token } });
  return new NextResponse(await res.text(), { status: res.status, headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="interview.ics"' } });
}
