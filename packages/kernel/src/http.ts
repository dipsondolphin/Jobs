import type { ZodTypeAny, z } from "zod";
import { ZodError } from "zod";
import { validationFailed } from "./errors.ts";

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  try {
    return schema.parse(data);
  } catch (err) {
    if (err instanceof ZodError) {
      throw validationFailed(
        err.issues.map((i) => ({ path: i.path.join(".") || "(root)", message: i.message })),
      );
    }
    throw err;
  }
}

export function safeParse<T extends ZodTypeAny>(schema: T, data: unknown):
  | { ok: true; value: z.infer<T> }
  | { ok: false; errors: Array<{ path: string; message: string }> } {
  const result = schema.safeParse(data);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => ({ path: i.path.join(".") || "(root)", message: i.message })),
  };
}

export interface CursorPayload {
  [key: string]: string | number | null;
}

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursor<T extends CursorPayload>(cursor: string | undefined | null): T | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function clientIp(headers: Record<string, unknown>, fallback?: string): string {
  const cf = headers["cf-connecting-ip"];
  if (typeof cf === "string") return cf;
  const xff = headers["x-forwarded-for"];
  if (typeof xff === "string") return xff.split(",")[0]!.trim();
  return fallback ?? "0.0.0.0";
}

export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (m) => "\\" + m);
}
