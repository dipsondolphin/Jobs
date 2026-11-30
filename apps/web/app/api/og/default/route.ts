import { NextResponse } from "next/server";
import sharp from "sharp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0b1220"/><text x="64" y="120" font-family="Arial" font-size="30" fill="#94a3b8">Dexxa Jobs OS</text><text x="64" y="300" font-family="Arial" font-size="64" font-weight="700" fill="#f8fafc">Verified jobs. Transparent pay.</text><text x="64" y="390" font-family="Arial" font-size="32" fill="#cbd5e1">jobs.dexxabyte.com</text></svg>';
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new NextResponse(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}
