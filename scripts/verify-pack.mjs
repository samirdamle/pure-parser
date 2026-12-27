import { execSync } from "node:child_process";

const out = execSync("npm pack --dry-run --json", { encoding: "utf8" });
const data = JSON.parse(out);
const pkg = Array.isArray(data) ? data[0] : data.files ? data : Object.values(data)[0];
const files = pkg.files.map((f) => f.path);
const allowed = /^(package\.json|README\.md|LICENSE|SECURITY\.md|dist\/)/;
const unexpected = files.filter((p) => !allowed.test(p));

if (unexpected.length > 0) {
  throw new Error(`Unexpected files in npm tarball: ${unexpected.join(", ")}`);
}

console.log(`Pack check OK: ${files.length} files`);
