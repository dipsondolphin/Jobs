import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { getSession } from "@/lib/auth";

const MEDIA_DIR = process.env.MEDIA_DIR ?? path.resolve(process.cwd(), "..", "..", "var", "uploads");
const SIZES = [64, 128, 256];

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ detail: "A file is required" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ detail: "Maximum size is 5MB" }, { status: 413 });
  const input = Buffer.from(await file.arrayBuffer());
  let image;
  try { image = sharp(input).rotate(); } catch { return NextResponse.json({ detail: "Unsupported image" }, { status: 415 }); }
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height) return NextResponse.json({ detail: "Unsupported image" }, { status: 415 });
  await mkdir(MEDIA_DIR, { recursive: true });
  const id = randomBytes(10).toString("hex");
  const urls: Record<string, string> = {};
  for (const size of SIZES) {
    const buffer = await image.clone().resize(size, size, { fit: "cover", position: "centre" }).webp({ quality: 82 }).toBuffer();
    const name = id + "-" + size + ".webp";
    await writeFile(path.join(MEDIA_DIR, name), buffer);
    urls[String(size)] = "/api/media/" + name;
  }
  return NextResponse.json({ id, width: metadata.width, height: metadata.height, urls, url: urls["256"] });
}
