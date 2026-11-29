import { readFileSync } from "node:fs";

const css = readFileSync("apps/web/app/globals.css", "utf8");
const luminance = (hex) => {
  const value = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const la = luminance(a); const lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
const resolve = (block, name) => {
  const match = new RegExp("--" + name + ":\\s*(#[0-9a-fA-F]{6})").exec(block);
  return match ? match[1] : null;
};
const blocks = { light: ":root", dark: '[data-theme="dark"]', contrast: '[data-theme="contrast"]' };
let failures = 0;
for (const [theme, selector] of Object.entries(blocks)) {
  const index = css.indexOf(selector);
  if (index < 0) { if (theme === "dark") continue; console.log("missing theme", theme); failures++; continue; }
  const block = css.slice(index, css.indexOf("}", index));
  const pairs = [["text-primary", "background"], ["text-secondary", "surface"], ["text-muted", "surface"], ["text-inverse", "brand-primary"], ["text-link", "background"]];
  for (const [fg, bg] of pairs) {
    const foreground = resolve(block, fg); const background = resolve(block, bg);
    if (!foreground || !background) continue;
    const value = ratio(foreground, background);
    const ok = value >= 4.5;
    if (!ok) failures++;
    console.log((ok ? "PASS" : "FAIL") + " [" + theme + "] " + fg + " on " + bg + " = " + value.toFixed(2) + ":1");
  }
}
if (failures > 0) { console.error(failures + " contrast failure(s)"); process.exit(1); }
console.log("Contrast checks passed.");
