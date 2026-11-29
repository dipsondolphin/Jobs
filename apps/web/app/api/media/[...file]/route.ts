import { NextResponse } from "next/server";
import path from "node:path";
import { readFile } from "node:fs/promises";

const MEDIA_DIR = process.env.MEDIA_DIR ?? path.resolve(process.cwd(), "..", "..", "var", "uploads");

export async function GET(_request: Request, { params }: { params: Promise<{ file: string[] }> }) {
  const { file } = await params;
  const name = path.basename(file.join("/"));
  if (!/^[a-f0-9]+-\d+\.webp$/.test(name)) return new NextResponse("Not found", { status: 404 });
  try {
    const buffer = await readFile(path.join(MEDIA_DIR, name));
    return new NextResponse(buffer, { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
