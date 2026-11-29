import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { badRequest } from "./errors.ts";

export interface StoredObject {
  key: string;
  size: number;
  contentType: string;
  checksum: string;
  url: string;
}

const ALLOWED_TYPES: Record<string, number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [0x50, 0x4b, 0x03, 0x04],
};

const MAX_BYTES = 5 * 1024 * 1024;

function sniff(contentType: string, buffer: Buffer): boolean {
  const expected = ALLOWED_TYPES[contentType];
  if (!expected) return false;
  return expected.every((byte, i) => buffer[i] === byte);
}

/**
 * Object storage adapter. Local disk in development; swap put() for an
 * S3-compatible client in production behind the same interface.
 */
export function createLocalStorage(rootDir = path.resolve("var", "storage")) {
  return {
    async put(input: { ownerId: string; category: string; filename: string; contentType: string; data: Buffer }): Promise<StoredObject> {
      if (input.data.length > MAX_BYTES) throw badRequest("File exceeds the 5 MB limit");
      if (!sniff(input.contentType, input.data)) throw badRequest("File contents do not match the declared type");
      const safeName = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
      const key = input.category + "/" + input.ownerId + "/" + randomBytes(8).toString("hex") + "-" + safeName;
      const full = path.join(rootDir, key);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, input.data);
      return {
        key,
        size: input.data.length,
        contentType: input.contentType,
        checksum: createHash("sha256").update(input.data).digest("hex"),
        url: "/files/" + key,
      };
    },
    read(key: string): Buffer | null {
      if (key.includes("..")) return null;
      const full = path.join(rootDir, key);
      return existsSync(full) ? readFileSync(full) : null;
    },
  };
}

export function signStorageUrl(key: string, secret: string, ttlSeconds = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", secret).update(key + ":" + exp).digest("base64url");
  return "/api/v1/public/files?key=" + encodeURIComponent(key) + "&exp=" + exp + "&sig=" + sig;
}

export function verifyStorageUrl(key: string, exp: number, sig: string, secret: string): boolean {
  if (!key || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", secret).update(key + ":" + exp).digest("base64url");
  const left = Buffer.from(sig); const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
