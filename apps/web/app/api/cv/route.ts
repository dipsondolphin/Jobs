import { NextResponse } from "next/server";
import { cookies } from "next/headers";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";

export async function GET() {
  const token = (await cookies()).get("dexxa_at")?.value;
  if (!token) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const res = await fetch(GATEWAY + "/api/v1/candidates/me/cv.pdf", { headers: { authorization: "Bearer " + token }, cache: "no-store" });
  if (!res.ok) return NextResponse.json({ code: "cv_failed" }, { status: res.status });
  const buffer = await res.arrayBuffer();
  return new NextResponse(buffer, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": 'attachment; filename="dexxa-cv.pdf"',
      "cache-control": "private, no-store",
    },
  });
}
