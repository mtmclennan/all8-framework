// Writes wrangler.generated.json for the selected site and target.
// Usage: SITE_ID=<id> node scripts/deploy-config.ts preview|production
import fs from "node:fs";
import path from "node:path";

import { resolveSiteId } from "../src/lib/content/repository.ts";
import { generateWranglerConfig, type Target } from "../src/lib/deploy/config.ts";

const target = (process.argv[2] ?? "preview") as Target;
if (target !== "preview" && target !== "production") {
  console.error("Target must be preview or production");
  process.exit(1);
}
const id = resolveSiteId();
const config = generateWranglerConfig(path.join("sites", id), target);
const outFile = process.argv[3] ?? "wrangler.generated.json";
fs.writeFileSync(outFile, JSON.stringify(config, null, 2) + "\n");
console.log(`[deploy-config] wrote ${outFile} for site=${id} target=${target} worker=${config.name}`);
