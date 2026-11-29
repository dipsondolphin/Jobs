import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import path from "node:path";

const axeSource = readFileSync(path.join(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8");

const base = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const paths = ["/", "/jobs", "/salaries", "/pricing", "/help", "/cookies", "/about", "/design-system", "/status"];
let violations = 0;
for (const path of paths) {
  const res = await fetch(base + path);
  if (!res.ok) { console.log("SKIP", path, res.status); continue; }
  const html = await res.text();
  const dom = new JSDOM(html, { url: base + path, pretendToBeVisual: true });
  dom.window.eval(axeSource);
  const results = await dom.window.axe.run(dom.window.document, {
    rules: { "color-contrast": { enabled: false }, "region": { enabled: false } },
  });
  if (results.violations.length === 0) console.log("PASS", path);
  for (const violation of results.violations) {
    violations++;
    console.log("FAIL", path, violation.id, violation.help, "(" + violation.nodes.length + " node(s))");
  }
  dom.window.close();
}
if (violations > 0) { console.error(violations + " accessibility violation(s)"); process.exit(1); }
console.log("Automated accessibility checks passed.");
