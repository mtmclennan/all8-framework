// Production-readiness gate. Run before every deployment (CI runs it too).
//   SITE_ID=<id> node scripts/preflight.ts production [--remote]
// Checks: content (as a production build would), deploy.json, generated Worker
// config (same validator the Worker uses at runtime), built output present and
// built for the right site/env, and — with --remote — that every required
// secret exists on the deployed Worker.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { resolveSiteId } from "../src/lib/content/repository.ts";
import { validateSitePack } from "../src/lib/content/validate.ts";
import { generateWranglerConfig, preflightDeploy, requiredSecrets, type Target } from "../src/lib/deploy/config.ts";
import { readConfig } from "../src/lib/deploy/runtime.ts";

const target = (process.argv[2] ?? "production") as Target;
const remote = process.argv.includes("--remote");
const id = resolveSiteId();
const siteDir = path.join("sites", id);
const errors: string[] = [];
const warnings: string[] = [];

for (const f of validateSitePack(siteDir, target === "production" ? "production" : "preview")) (f.level === "error" ? errors : warnings).push(`content: ${f.message}`);
for (const f of preflightDeploy(siteDir, target)) (f.level === "error" ? errors : warnings).push(`deploy: ${f.message}`);

let workerName = "";
try {
  const cfg = generateWranglerConfig(siteDir, target);
  workerName = cfg.name;
  const secrets = requiredSecrets(siteDir, target);
  // Evaluate the Worker's own runtime validation, assuming required secrets are present;
  // presence itself is verified with --remote.
  const assumed = Object.fromEntries(secrets.map((s) => [s, "set"]));
  const runtime = readConfig({ ...cfg.vars, ...assumed, LEAD_RATE_LIMITER: {}, UPLOADS: cfg.r2_buckets ? {} : undefined } as never);
  // Some checks depend on secret VALUES that preflight cannot see (it only assumes the secret exists);
  // the Worker reports those itself at /api/health once deployed.
  const valueDependent = new Set(["notify_not_authorized", "turnstile_test_key"]);
  for (const p of runtime.problems) {
    if (valueDependent.has(p.code)) warnings.push(`worker (checked at runtime via /api/health, depends on a secret value): ${p.message}`);
    else errors.push(`worker: ${p.message}`);
  }
  if (remote) {
    try {
      const out = execFileSync("npx", ["wrangler", "secret", "list", "--name", cfg.name, "--format", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      const present = new Set((JSON.parse(out) as Array<{ name: string }>).map((s) => s.name));
      for (const s of secrets) if (!present.has(s)) errors.push(`secret ${s} is not set on ${cfg.name} (wrangler secret put ${s} --name ${cfg.name})`);
    } catch (e) {
      errors.push(`could not list secrets for ${cfg.name}: ${(e as Error).message.split("\n")[0]}`);
    }
  } else warnings.push(`secrets not verified (run with --remote): ${secrets.join(", ")}`);
} catch (e) {
  errors.push(`deploy config: ${(e as Error).message}`);
}

const info = path.join("src", "generated", "build-info.json");
if (!fs.existsSync("out/index.html")) errors.push("No build in out/ — run the build for this site and target first.");
else if (fs.existsSync(info)) {
  const b = JSON.parse(fs.readFileSync(info, "utf8")) as { siteId: string; deploymentEnv: string };
  if (b.siteId !== id || b.deploymentEnv !== target) errors.push(`out/ was built for site=${b.siteId} env=${b.deploymentEnv}, not site=${id} env=${target}.`);
}

for (const w of warnings) console.warn(`  warn  ${w}`);
for (const e of errors) console.error(`  ERROR ${e}`);
console.log(`[preflight] site=${id} target=${target} worker=${workerName || "?"}: ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
