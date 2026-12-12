import fs from "node:fs";
import path from "node:path";

import { z } from "zod";

import { SiteConfigSchema, type SiteConfig } from "../site/schema.ts";
import { isTurnstileTestKey } from "./runtime.ts";

/**
 * Per-site deployment settings (sites/<id>/deploy.json) → the Worker's
 * wrangler config. Nothing customer-specific is hardcoded in the framework:
 * `npm run deploy:config -- <target>` regenerates wrangler.generated.json for
 * the selected site, and preflight validates it before any deploy.
 */
const PLACEHOLDER = /REPLACE|TODO|XXXX|<.*>/i;

const TargetSchema = z.object({
  /** D1 database id from `wrangler d1 create`. */
  d1DatabaseId: z.string().min(1),
  /** Unique per account, see Cloudflare rate limiting binding docs. */
  rateLimitNamespaceId: z.string().regex(/^\d+$/),
  /**
   * Optional GTM container for THIS target. Production uses site.json's
   * container; previews load tags only if a separate test container is set
   * here, so QA never contaminates production analytics.
   */
  gtmContainerId: z.string().regex(/^GTM-[A-Z0-9]+$/).optional(),
  /** Public Turnstile site key for this hostname. */
  turnstileSiteKey: z.string().optional(),
  /** Hostnames allowed to POST to /api/*. Production defaults to the canonical host (+ www/apex twin). */
  allowedHosts: z.array(z.string().regex(/^[a-z0-9.-]+(:\d+)?$/)).default([]),
  routes: z.array(z.object({ pattern: z.string(), custom_domain: z.boolean().default(true) })).default([]),
  retentionDays: z.number().int().min(1).max(3650),
  /**
   * Preview only: send REAL email through Brevo instead of simulating it, but
   * only to the addresses in the TEST_RECIPIENTS secret. Used to validate the
   * email path before launch. Ignored (and reported) for production.
   */
  liveEmail: z.boolean().default(false),
  /** R2 bucket for optional uploads (private). */
  uploadsBucket: z.string().regex(/^[a-z0-9-]{3,63}$/).optional(),
});

export const DeployConfigSchema = z.object({
  workerName: z.string().regex(/^[a-z0-9-]{3,54}$/, "lowercase letters, digits and dashes"),
  compatibilityDate: z.iso.date(),
  /** Destinations every lead must reach. */
  destinations: z.array(z.enum(["email:internal", "email:ack", "webhook"])).min(1),
  /** Non-secret notification settings. Secrets are set with `wrangler secret put`. */
  notifyEmailTo: z.string().optional(),
  notifyEmailFrom: z.email().optional(),
  production: TargetSchema,
  preview: TargetSchema,
});
export type DeployConfig = z.infer<typeof DeployConfigSchema>;
export type Target = "production" | "preview";

export function loadDeployConfig(siteDir: string): DeployConfig {
  const file = path.join(siteDir, "deploy.json");
  if (!fs.existsSync(file)) throw new Error(`${file} is missing (copy docs/templates/deploy.example.json)`);
  return DeployConfigSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
}

export function productionHosts(site: SiteConfig, target: DeployConfig["production"]): string[] {
  if (target.allowedHosts.length) return target.allowedHosts;
  const host = new URL(site.canonicalOrigin).host;
  const twin = host.startsWith("www.") ? host.slice(4) : `www.${host}`;
  return [host, twin];
}

export function generateWranglerConfig(siteDir: string, target: Target) {
  const site = SiteConfigSchema.parse(JSON.parse(fs.readFileSync(path.join(siteDir, "site.json"), "utf8")));
  const deploy = loadDeployConfig(siteDir);
  const t = deploy[target];
  const redirects = JSON.parse(fs.existsSync(path.join(siteDir, "redirects.json")) ? fs.readFileSync(path.join(siteDir, "redirects.json"), "utf8") : "{}") as { gone?: string[] };
  const gone = redirects.gone ?? [];
  const name = target === "production" ? deploy.workerName : `${deploy.workerName}-preview`;
  const ack = site.forms.acknowledgment;
  const vars: Record<string, string> = {
    SITE_ID: site.id,
    DEPLOYMENT_ENV: target,
    BUSINESS_NAME: site.publicName,
    ALLOWED_ORIGINS: (target === "production" ? productionHosts(site, t) : t.allowedHosts).join(","),
    REQUIRED_DESTINATIONS: deploy.destinations.join(","),
    RETENTION_DAYS: String(t.retentionDays),
    GONE_PATHS: gone.join(","),
    FORM_DEFINITIONS: JSON.stringify({ definitions: site.forms.definitions, services: site.forms.services.map((s) => s.value) }),
    UPLOAD_MODE: t.uploadsBucket ? site.uploads.mode : "disabled",
    ...(target === "preview" && t.liveEmail ? { PREVIEW_LIVE_EMAIL: "true" } : {}),
    UPLOAD_MAX_FILES: String(site.uploads.maxFiles),
    UPLOAD_MAX_BYTES: String(site.uploads.maxMb * 1048576),
    UPLOAD_MAX_PIXELS: String(site.uploads.maxMegapixels * 1_000_000),
    ...(ack ? { ACK_TEMPLATE: JSON.stringify(ack) } : {}),
    ...(deploy.notifyEmailTo ? { NOTIFY_EMAIL_TO: deploy.notifyEmailTo } : {}),
    ...(deploy.notifyEmailFrom ? { NOTIFY_EMAIL_FROM: deploy.notifyEmailFrom } : {}),
  };
  return {
    $schema: "node_modules/wrangler/config-schema.json",
    name,
    main: "worker/src/index.ts",
    compatibility_date: deploy.compatibilityDate,
    assets: {
      directory: "./out",
      binding: "ASSETS",
      html_handling: "auto-trailing-slash",
      not_found_handling: "404-page",
      run_worker_first: ["/api/*", ...gone],
    },
    observability: { enabled: true },
    triggers: { crons: ["*/10 * * * *"] },
    vars,
    d1_databases: [{ binding: "DB", database_name: `${name}-leads`, database_id: t.d1DatabaseId, migrations_dir: "worker/migrations" }],
    ratelimits: [{ name: "LEAD_RATE_LIMITER", namespace_id: t.rateLimitNamespaceId, simple: { limit: 5, period: 60 } }],
    ...(t.uploadsBucket ? { r2_buckets: [{ binding: "UPLOADS", bucket_name: t.uploadsBucket }] } : {}),
    // Cloudflare Images binding: decode + re-encode uploaded photos (free tier includes a monthly transformation allowance).
    ...(t.uploadsBucket && site.uploads.mode !== "disabled" ? { images: { binding: "IMAGES" } } : {}),
    ...(t.routes.length ? { routes: t.routes } : { workers_dev: true }),
  };
}

export type PreflightFinding = { level: "error" | "warning"; message: string };

/** Static deploy checks (no network). Secret presence is checked separately with --remote. */
export function preflightDeploy(siteDir: string, target: Target): PreflightFinding[] {
  const out: PreflightFinding[] = [];
  let deploy: DeployConfig;
  try {
    deploy = loadDeployConfig(siteDir);
  } catch (e) {
    return [{ level: "error", message: e instanceof z.ZodError ? `deploy.json: ${e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` : (e as Error).message }];
  }
  const site = SiteConfigSchema.parse(JSON.parse(fs.readFileSync(path.join(siteDir, "site.json"), "utf8")));
  const t = deploy[target];
  const err = (message: string) => out.push({ level: "error", message });
  if (site.demo && target === "production") err("Demo sites cannot be deployed to production.");
  if (PLACEHOLDER.test(t.d1DatabaseId)) err(`deploy.json ${target}.d1DatabaseId is a placeholder — run wrangler d1 create.`);
  if (target === "production" && t.rateLimitNamespaceId === deploy.preview.rateLimitNamespaceId) err("production and preview must use different rateLimitNamespaceId values.");
  if (target === "production" && isTurnstileTestKey(t.turnstileSiteKey)) err("deploy.json production.turnstileSiteKey is a Cloudflare test key; production needs the site's real widget key.");
  else if (!t.turnstileSiteKey || PLACEHOLDER.test(t.turnstileSiteKey)) (target === "production" ? err : (m: string) => out.push({ level: "warning", message: m }))(`deploy.json ${target}.turnstileSiteKey is not set.`);
  // Reserved example domains (RFC 2606) are template leftovers; production mail and routes must be real.
  const EXAMPLE = /(^|[.@])(example\.(com|org|net)|[a-z0-9-]+\.(example|test|invalid))$/i;
  if (target === "production") {
    for (const [k, v] of [["notifyEmailTo", deploy.notifyEmailTo], ["notifyEmailFrom", deploy.notifyEmailFrom]] as const) if (v && EXAMPLE.test(v)) err(`deploy.json ${k} (${v}) is an example address — set the business's real address.`);
    for (const r of t.routes) if (EXAMPLE.test(r.pattern.split("/")[0] ?? "")) err(`deploy.json production route ${r.pattern} is an example domain.`);
  }
  if (target === "preview" && t.gtmContainerId && t.gtmContainerId === site.analytics.gtmContainerId) err("preview.gtmContainerId must be a separate test container, not the production one.");
  if (target === "preview" && !t.allowedHosts.length) err("deploy.json preview.allowedHosts must list the preview hostname (e.g. <worker>-preview.<subdomain>.workers.dev).");
  if (target === "production" && !t.routes.length) out.push({ level: "warning", message: "No production routes: the Worker will only be reachable on workers.dev." });
  if (deploy.destinations.includes("email:internal") && (!deploy.notifyEmailTo || !deploy.notifyEmailFrom)) err("email:internal needs notifyEmailTo and notifyEmailFrom in deploy.json.");
  if (deploy.destinations.includes("email:ack") && !site.forms.acknowledgment) err("email:ack needs site.json forms.acknowledgment (approved wording).");
  if (deploy.destinations.includes("email:ack") && site.forms.acknowledgment && target === "production" && site.forms.acknowledgment.verification?.status !== "confirmed") err("Acknowledgment email wording must be confirmed by the business.");
  if (target === "production" && t.liveEmail) err("deploy.json production.liveEmail is a preview-only setting; production always sends real email.");
  if (site.uploads.mode !== "disabled" && !t.uploadsBucket) err(`uploads.mode is "${site.uploads.mode}" but deploy.json ${target}.uploadsBucket is not set.`);
  if (site.uploads.mode === "documents" && target === "production") out.push({ level: "warning", message: "Document uploads need SCANNER_URL and SCANNER_SECRET secrets and a customer-approved privacy arrangement for the scanning service (docs/uploads.md)." });
  for (const r of t.routes) {
    const host = r.pattern.split("/")[0];
    if (target === "production" && host && !productionHosts(site, t).includes(host)) out.push({ level: "warning", message: `Route ${r.pattern} is not in the allowed hosts; forms posted from it would be rejected.` });
  }
  return out;
}

/** Secrets each deployment needs, derived from configuration. */
export function requiredSecrets(siteDir: string, target: Target): string[] {
  const deploy = loadDeployConfig(siteDir);
  const s = new Set<string>(["HASH_SALT"]);
  if (target === "production") ["TURNSTILE_SECRET", "ALERT_WEBHOOK_URL", "HEALTH_TOKEN"].forEach((x) => s.add(x));
  if (deploy.destinations.some((d) => d.startsWith("email:")) && (target === "production" || deploy.preview.liveEmail)) s.add("BREVO_API_KEY");
  if (target === "preview" && deploy.preview.liveEmail) s.add("TEST_RECIPIENTS");
  if (deploy.destinations.includes("webhook")) ["LEAD_WEBHOOK_URL", "LEAD_WEBHOOK_SECRET"].forEach((x) => s.add(x));
  const site = SiteConfigSchema.parse(JSON.parse(fs.readFileSync(path.join(siteDir, "site.json"), "utf8")));
  if (site.uploads.mode === "documents" && target === "production") ["SCANNER_URL", "SCANNER_SECRET"].forEach((x) => s.add(x));
  return [...s];
}
