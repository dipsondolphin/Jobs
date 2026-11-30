import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = "services";
let failures = 0;
for (const service of await readdir(root, { withFileTypes: true })) {
  if (!service.isDirectory()) continue;
  const files = [path.join(root, service.name, "src", "main.ts"), path.join(root, service.name, "src", "routes.ts")];
  let source = "";
  for (const file of files) source += await readFile(file, "utf8").catch(() => "");
  if (!source) continue;
  const seen = new Set();
  for (const match of source.matchAll(/app\.(get|post|put|patch|delete)\("([^"]+)"/g)) {
    const [, method, route] = match;
    if (route.startsWith("/.well-known/")) continue;
    if (service.name === "gateway" ? !/^\/api\/v1\//.test(route) : !/^\/(v1|v2|scim)\//.test(route)) { console.error(service.name + ": non-versioned route " + method.toUpperCase() + " " + route); failures += 1; }
    const key = method.toUpperCase() + " " + route;
    if (seen.has(key)) { console.error(service.name + ": duplicate route " + key); failures += 1; }
    seen.add(key);
  }
  console.log(service.name + ": " + seen.size + " routes");
}
if (failures) process.exit(1);
console.log("contracts ok");
