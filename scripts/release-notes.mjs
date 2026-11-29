import { execFileSync } from "node:child_process";
const since = process.env.SINCE_TAG ?? "";
const range = since ? since + "..HEAD" : "HEAD";
const log = execFileSync("git", ["log", range, "--pretty=format:%h %s"], { encoding: "utf8" }).trim();
console.log("# Release notes\n");
console.log(log ? log.split("\n").map((line) => "- " + line).join("\n") : "- No changes");
