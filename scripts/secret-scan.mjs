import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
const patterns = [
  [/-----BEGIN (RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/, "private key"],
  [/AKIA[0-9A-Z]{16}/, "AWS access key"],
  [/gh[pousr]_[A-Za-z0-9]{36,}/, "GitHub token"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/sk-(live|test)[A-Za-z0-9]{20,}/, "Stripe secret key"],
  [/AIza[0-9A-Za-z_-]{35}/, "Google API key"],
  [/eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, "hard-coded JWT"],
];
let findings = 0;
for (const file of files) {
  if (/\.(png|jpg|jpeg|webp|gif|ico|pdf|zip|woff2?|lock)$/i.test(file)) continue;
  if (file === "pnpm-lock.yaml" || file === "package-lock.json") continue;
  const text = await readFile(file, "utf8").catch(() => "");
  for (const [pattern, label] of patterns) {
    if (pattern.test(text)) { console.error("SECRET " + label + " in " + file); findings += 1; }
  }
}
if (findings) { console.error("secret scan failed: " + findings + " finding(s)"); process.exit(1); }
console.log("secret scan passed (" + files.length + " tracked files)");
