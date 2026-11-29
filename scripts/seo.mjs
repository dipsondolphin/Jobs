const base = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const checks = [
  ["/", "WebSite"],
  ["/jobs", "ItemList"],
  ["/companies", "ItemList"],
  ["/universities", "ItemList"],
  ["/salaries", "Dataset"],
  ["/about", "WebPage"],
];
let failures = 0;
for (const [route, type] of checks) {
  const res = await fetch(base + route);
  const html = await res.text();
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((match) => match[1]);
  const found = blocks.some((block) => { try { return JSON.stringify(JSON.parse(block)).includes(type); } catch { return false; } });
  if (!found) { failures++; console.log("FAIL", route, "missing", type); } else console.log("PASS", route, type);
}
const jobsHtml = await fetch(base + "/jobs").then((res) => res.text());
if (!/hreflang="en"/i.test(jobsHtml)) { failures++; console.log("FAIL /jobs missing hreflang"); } else console.log("PASS /jobs hreflang");

const sitemap = await fetch(base + "/sitemap.xml");
const xml = await sitemap.text();
if (!xml.includes("<urlset") || !xml.includes("/jobs/")) { failures++; console.log("FAIL sitemap missing job urls"); }
else console.log("PASS sitemap", (xml.match(/<url>/g) ?? []).length, "urls");
if (failures) process.exit(1);
console.log("SEO checks passed.");
