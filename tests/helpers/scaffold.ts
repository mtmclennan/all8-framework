import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * A freshly initialised customer pack, exactly as `npm run new-site` writes it,
 * in a temporary directory. Tests use it instead of any real customer's pack,
 * so the framework repository never needs one.
 */
export function scaffoldSite(id = "sample", name = "Sample Trades Co", origin = "https://www.sample-trades.example"): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "all8-scaffold-"));
  execFileSync("node", ["scripts/new-site.mjs", "--sites-dir", root, id, name, origin], { stdio: "ignore" });
  return path.join(root, id);
}
