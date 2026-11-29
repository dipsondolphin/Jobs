import { NextResponse } from "next/server";
import sharp from "sharp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
function escape(value: string) { return String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string)); }

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const data = await fetch(GATEWAY + "/api/v1/employers/slug/" + slug, { cache: "no-store" }).then((res) => res.json()).catch(() => ({}));
    const org = data.organisation ?? {};
    const title = String(org.name ?? "Company").slice(0, 42);
    const subtitle = [org.industry, org.city, org.verification_status === "verified" ? "Verified employer" : ""].filter(Boolean).join(" · ");
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0b1220"/><text x="64" y="120" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#94a3b8">Dexxa Jobs OS</text><text x="64" y="300" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="700" fill="#f8fafc">' + escape(title) + '</text><text x="64" y="390" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="#cbd5e1">' + escape(subtitle) + '</text></svg>';
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    return new NextResponse(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" } });
  } catch (error) {
    return NextResponse.json({ detail: (error as Error).message }, { status: 500 });
  }
}
