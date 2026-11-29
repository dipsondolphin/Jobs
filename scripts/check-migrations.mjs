import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("services");
const services = await readdir(root, { withFileTypes: true });
let failures = 0;
for (const service of services.filter((entry) => entry.isDirectory())) {
  const dir = path.join(root, service.name, "migrations");
  let files;
  try { files = await readdir(dir); } catch { continue; }
  const sql = files.filter((file) => file.endsWith(".sql")).sort();
  const numbers = sql.map((file) => Number(file.slice(0, 4)));
  const duplicates = numbers.filter((value, index) => numbers.indexOf(value) !== index);
  if (duplicates.length) { console.error(service.name + ": duplicate migration numbers", duplicates); failures += 1; }
  for (let index = 1; index < numbers.length; index += 1) {
    if (numbers[index] <= numbers[index - 1]) { console.error(service.name + ": migrations out of order at " + sql[index]); failures += 1; }
  }
  for (const file of sql) {
    const content = await readFile(path.join(dir, file), "utf8");
    if (!content.trim()) { console.error(service.name + "/" + file + ": empty migration"); failures += 1; }
    if (/DROP\s+SCHEMA/i.test(content)) { console.error(service.name + "/" + file + ": destructive DROP SCHEMA"); failures += 1; }
  }
  console.log(service.name + ": " + sql.length + " migrations");
}
if (failures) process.exit(1);
console.log("migrations ok");
