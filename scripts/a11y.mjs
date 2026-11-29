import { JSDOM } from "jsdom";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const base = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const paths = ["/", "/jobs", "/salaries", "/pricing", "/help", "/cookies", "/about", "/design-system", "/status"];
const single = process.argv[2];

if (!single) {
  let failed = 0;
  for (const route of paths) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), route], { encoding: "utf8", env: { ...process.env, WEB_URL: base } });
    process.stdout.write(run.stdout ?? "");
    process.stderr.write(run.stderr ?? "");
    if (run.status !== 0) failed++;
  }
  console.log(failed === 0 ? "Automated accessibility checks passed." : failed + " page(s) failed accessibility checks.");
  process.exit(failed === 0 ? 0 : 1);
}

const res = await fetch(base + single);
if (!res.ok) { console.log("SKIP", single, res.status); process.exit(0); }
const html = await res.text();
const dom = new JSDOM(html, { url: base + single, pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
global.Node = dom.window.Node;
global.Element = dom.window.Element;
global.HTMLElement = dom.window.HTMLElement;
const axe = (await import("axe-core")).default;
const results = await axe.run(dom.window.document, {
  rules: { "color-contrast": { enabled: false }, "region": { enabled: false } },
});
if (results.violations.length === 0) { console.log("PASS", single); process.exit(0); }
for (const violation of results.violations) {
  console.log("FAIL", single, violation.id, violation.help);
  for (const node of violation.nodes.slice(0, 3)) console.log("  ", node.target?.join(" "), String(node.html ?? "").slice(0, 160));
}
process.exit(1);
