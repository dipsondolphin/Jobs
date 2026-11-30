import { NextResponse } from "next/server";
import sharp from "sharp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function esc(v: string) { return String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string)); }
export async function GET(_req: Request, { params }: { params: Promise<{ country: string; title: string }> }) {
  const { country, title } = await params;
  const role = decodeURIComponent(title).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0b1220"/><text x="64" y="110" font-family="Arial" font-size="30" fill="#94a3b8">Dexxa Jobs OS · Salary intelligence</text><text x="64" y="290" font-family="Arial" font-size="54" font-weight="700" fill="#f8fafc">' + esc(role) + '</text><text x="64" y="370" font-family="Arial" font-size="34" fill="#cbd5e1">Salary in ' + esc(country.toUpperCase()) + '</text><text x="64" y="440" font-family="Arial" font-size="26" fill="#94a3b8">Verified postings + anonymous submissions</text></svg>';
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new NextResponse(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" } });
}
