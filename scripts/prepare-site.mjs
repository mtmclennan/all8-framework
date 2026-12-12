// Copies the selected site pack's public assets and theme into the app and
// writes Cloudflare _redirects/_headers. Generated files are gitignored.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sitesDir = path.join(root, "sites");
const available = fs.readdirSync(sitesDir).filter((d) => fs.existsSync(path.join(sitesDir, d, "site.json")));
const marker = ".all8/framework.json";
const recorded = fs.existsSync(marker) ? JSON.parse(fs.readFileSync(marker, "utf8")).siteId : undefined;
const id = process.env.SITE_ID?.trim() || (recorded && available.includes(recorded) ? recorded : undefined) || (available.length === 1 ? available[0] : undefined);
if (!id || !available.includes(id)) {
  console.error(`[prepare-site] Set SITE_ID to one of: ${available.join(", ")}`);
  process.exit(1);
}
const env = ["production", "preview", "test"].includes(process.env.DEPLOYMENT_ENV) ? process.env.DEPLOYMENT_ENV : "development";
const siteDir = path.join(sitesDir, id);

// 1. public assets -> public/site
const dest = path.join(root, "public", "site");
fs.rmSync(dest, { recursive: true, force: true });
if (fs.existsSync(path.join(siteDir, "public"))) fs.cpSync(path.join(siteDir, "public"), dest, { recursive: true });

// 2. theme tokens
fs.copyFileSync(path.join(siteDir, "theme.css"), path.join(root, "src", "styles", "site-theme.css"));

// 3. redirects (Workers Static Assets _redirects format). Gone URLs are handled
//    by the Worker (410), see worker/src/index.ts.
const redirectsFile = path.join(siteDir, "redirects.json");
const { redirects = [], gone = [] } = fs.existsSync(redirectsFile) ? JSON.parse(fs.readFileSync(redirectsFile, "utf8")) : {};
const seen = new Set();
const lines = [];
for (const r of redirects) {
  if (!r.from.startsWith("/") || !r.to.startsWith("/")) throw new Error(`Redirects must be site-relative: ${JSON.stringify(r)}`);
  if (seen.has(r.from)) throw new Error(`Duplicate redirect source ${r.from}`);
  if (redirects.some((x) => x.from === r.to)) throw new Error(`Redirect chain: ${r.from} -> ${r.to} -> …`);
  seen.add(r.from);
  lines.push(`${r.from} ${r.to} 301`);
}
fs.writeFileSync(path.join(root, "public", "_redirects"), lines.join("\n") + "\n");

// 4. security + caching headers. Non-production deployments are never indexable.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com",
  "frame-src https://challenges.cloudflare.com https://www.googletagmanager.com",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");
const headers = [
  "/*",
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  X-Frame-Options: DENY",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()",
  "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
  `  Content-Security-Policy: ${csp}`,
  ...(env === "production" ? [] : ["  X-Robots-Tag: noindex, nofollow"]),
  "/_next/static/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "/site/*",
  "  Cache-Control: public, max-age=86400",
];
fs.writeFileSync(path.join(root, "public", "_headers"), headers.join("\n") + "\n");

// 5. build-time site id for the client bundle (no secrets).
fs.mkdirSync(path.join(root, "src", "generated"), { recursive: true });
fs.writeFileSync(path.join(root, "src", "generated", "build-info.json"), JSON.stringify({ siteId: id, deploymentEnv: env, gone }, null, 2));
console.log(`[prepare-site] site=${id} env=${env} assets, theme, ${lines.length} redirect(s), headers written`);
