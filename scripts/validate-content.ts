// Validates the selected site pack. Exit code 1 on any error.
// Usage: SITE_ID=<id> DEPLOYMENT_ENV=production npm run validate:content
import path from "node:path";

import { deploymentEnv, resolveSiteId } from "../src/lib/content/repository.ts";
import { validateSitePack } from "../src/lib/content/validate.ts";

const id = resolveSiteId();
const env = deploymentEnv();
const findings = validateSitePack(path.join(process.cwd(), "sites", id), env);
const errors = findings.filter((f) => f.level === "error");
const warnings = findings.filter((f) => f.level === "warning");
for (const w of warnings) console.warn(`  warn  ${w.message}`);
for (const e of errors) console.error(`  ERROR ${e.message}`);
console.log(`[validate] site=${id} env=${env}: ${errors.length} error(s), ${warnings.length} warning(s)`);
if (errors.length) process.exit(1);
