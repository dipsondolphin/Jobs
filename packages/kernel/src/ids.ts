import { randomBytes } from "node:crypto";

/* Monotonic ULID — lexicographically sortable, collision-safe within a process. */
const ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
let lastTime = -1;
let lastRandom: number[] = [];

function randomChars(len: number): number[] {
  const bytes = randomBytes(len);
  return Array.from(bytes, (b) => b % 32);
}

function encodeTime(time: number): string {
  let out = "";
  let t = time;
  for (let i = 9; i >= 0; i--) {
    out = ENCODING[t % 32]! + out;
    t = Math.floor(t / 32);
  }
  return out;
}

export function ulid(now = Date.now()): string {
  if (now === lastTime) {
    for (let i = lastRandom.length - 1; i >= 0; i--) {
      if (lastRandom[i]! < 31) {
        lastRandom[i]!++;
        break;
      }
      lastRandom[i] = 0;
    }
  } else {
    lastTime = now;
    lastRandom = randomChars(16);
  }
  return encodeTime(now) + lastRandom.map((n) => ENCODING[n]!).join("");
}

/** Prefixed, human-scannable identifiers: usr_01JC… */
export function newId(prefix: string): string {
  return `${prefix}_${ulid().toLowerCase()}`;
}

export function slugify(input: string, max = 80): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, max)
    .replace(/^-|-$/g, "") || "item";
}

export function shortCode(len = 8): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(len);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]!).join("");
}
