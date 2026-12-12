// Points the fictitious demo pack at the operator's isolated live-validation resources
// (docs/live-validation.md, step A3). Run it ONLY on the local branch
// `validation/live-dev`, which is never merged or pushed.
//
//   node scripts/live-dev-config.mjs --d1 <database-id> --subdomain <workers-subdomain> \
//     --turnstile-site-key <public site key> [--gtm GTM-XXXXXXX] \
//     [--notify-to qa@example.com --notify-from verified-sender@example.com --live-email] \
//     [--uploads disabled|images|documents]
//
// Takes only PUBLIC identifiers. Secrets are never passed here; they go to
// `wrangler secret put` (runbook, "Handling secrets").
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const die = (m) => {
  console.error(`[live-dev-config] ${m}`);
  process.exit(1);
};

const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8" }).trim();
if (branch !== "validation/live-dev") die(`Run this on the local branch validation/live-dev (current: ${branch}). Create it with: git switch -c validation/live-dev`);

const d1 = opt("d1");
const sub = opt("subdomain");
const siteKey = opt("turnstile-site-key");
if (!d1 || !/^[0-9a-f-]{36}$/.test(d1)) die("--d1 <database-id> (UUID from `wrangler d1 create`) is required");
if (!sub || !/^[a-z0-9-]+$/.test(sub)) die("--subdomain <your workers.dev subdomain> is required (dashboard → Workers & Pages → Subdomain)");
if (!siteKey) die("--turnstile-site-key is required (public key of the widget for the preview hostname)");
const gtm = opt("gtm");
if (gtm && !/^GTM-[A-Z0-9]+$/.test(gtm)) die("--gtm must look like GTM-XXXXXXX (a TEST container, never ALL8's production one)");
const uploads = opt("uploads") ?? "disabled";
if (!["disabled", "images", "documents"].includes(uploads)) die("--uploads must be disabled, images or documents");
const liveEmail = args.includes("--live-email");
if (liveEmail && (!opt("notify-to") || !opt("notify-from"))) die("--live-email needs --notify-to (an authorised test inbox) and --notify-from (your verified Brevo sender)");

const deployPath = "sites/demo/deploy.json";
const sitePath = "sites/demo/site.json";
const deploy = JSON.parse(fs.readFileSync(deployPath, "utf8"));
const site = JSON.parse(fs.readFileSync(sitePath, "utf8"));

deploy.workerName = "all8-framework-demo-dev";
const host = `all8-framework-demo-dev-preview.${sub}.workers.dev`;
deploy.preview = {
  ...deploy.preview,
  d1DatabaseId: d1,
  allowedHosts: [host],
  turnstileSiteKey: siteKey,
  retentionDays: 7,
  liveEmail,
};
if (gtm) deploy.preview.gtmContainerId = gtm;
else delete deploy.preview.gtmContainerId;
if (uploads === "disabled") delete deploy.preview.uploadsBucket;
else deploy.preview.uploadsBucket = "all8-framework-demo-dev-uploads";
if (opt("notify-to")) deploy.notifyEmailTo = opt("notify-to");
if (opt("notify-from")) deploy.notifyEmailFrom = opt("notify-from");

site.uploads = { ...site.uploads, mode: uploads };
for (const def of Object.values(site.forms?.definitions ?? {})) if (def.fields?.uploads && uploads === "disabled") def.fields.uploads = "hidden";

fs.writeFileSync(deployPath, JSON.stringify(deploy, null, 2) + "\n");
fs.writeFileSync(sitePath, JSON.stringify(site, null, 2) + "\n");
console.log(`[live-dev-config] demo pack → worker all8-framework-demo-dev-preview, host https://${host}, uploads ${uploads}, live email ${liveEmail ? "ON (TEST_RECIPIENTS only)" : "off (simulated)"}, GTM ${gtm ?? "none"}.`);
console.log("Next: npm run deploy:config -- preview   (then the runbook's migrate / secrets / build / deploy steps)");
