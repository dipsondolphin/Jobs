import { NextResponse } from "next/server";
import sharp from "sharp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const GATEWAY = process.env.GATEWAY_URL ?? "http://127.0.0.1:4000";
function esc(v: string) { return String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string)); }
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const data = await fetch(GATEWAY + "/api/v1/events/" + slug, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
    const event = data.event ?? {};
    const title = String(event.title ?? "Career event").slice(0, 40);
    const when = event.starts_at ? new Date(event.starts_at).toUTCString().slice(0, 22) : "";
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0b1220"/><text x="64" y="110" font-family="Arial" font-size="30" fill="#94a3b8">Dexxa Jobs OS · Events</text><text x="64" y="290" font-family="Arial" font-size="58" font-weight="700" fill="#f8fafc">' + esc(title) + '</text><text x="64" y="380" font-family="Arial" font-size="32" fill="#cbd5e1">' + esc(when + " · " + (event.location ?? "Online")) + '</text></svg>';
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    return new NextResponse(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" } });
  } catch (error) { return NextResponse.json({ detail: (error as Error).message }, { status: 500 }); }
}
