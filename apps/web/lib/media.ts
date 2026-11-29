export function mediaSrcSet(url?: string | null): string | undefined {
  if (!url) return undefined;
  const match = url.match(/^(\/api\/media\/[a-f0-9]+)-256\.webp$/);
  if (!match) return undefined;
  const base = match[1];
  return [64, 128, 256].map((size) => base + "-" + size + ".webp " + size + "w").join(", ");
}
