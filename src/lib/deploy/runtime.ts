
/**
 * Worker configuration, validated on every request.
 *
 * Production never "quietly works": every problem found here is reported to
 * the alert channel, exposed (to holders of HEALTH_TOKEN) on /api/health, and
 * checked before deployment by `npm run preflight`. Missing delivery
 * credentials do NOT downgrade to simulated delivery in production; the
 * destination stays pending so leads are delivered as soon as it is fixed.
 */

export const DestinationNames = ["email:internal", "email:ack", "webhook"] as const;
export type DestinationName = (typeof DestinationNames)[number];

export { AckTemplateSchema, type AckTemplate } from "../forms/definitions.ts";
import { AckTemplateSchema, type AckTemplate } from "../forms/definitions.ts";

export type ConfigProblem = { code: string; message: string };

export type WorkerConfig = {
  siteId: string;
  production: boolean;
  allowedHosts: string[];
  retentionDays: number;
  gonePaths: string[];
  /** Destinations this deployment must deliver to (from deploy.json → REQUIRED_DESTINATIONS). */
  destinations: DestinationName[];
  ack?: AckTemplate;
  /** Preview with live email: real sends, restricted to these addresses. Undefined = simulated (preview) or unrestricted (production). */
  liveEmailRecipients?: string[];
  uploads: { mode: "disabled" | "images" | "documents"; enabled: boolean; maxFiles: number; maxBytes: number; maxPixels: number; maxDimension: number; scanner: boolean };
  problems: ConfigProblem[];
};

/**
 * The subset of the Worker environment this validator reads. Bindings are only
 * checked for presence, so they are typed as `unknown` here; this keeps the
 * validator usable from Node scripts (preflight) and tests.
 */
export type ConfigEnv = {
  SITE_ID: string;
  DEPLOYMENT_ENV: string;
  ALLOWED_ORIGINS: string;
  REQUIRED_DESTINATIONS?: string;
  RETENTION_DAYS?: string;
  GONE_PATHS?: string;
  ACK_TEMPLATE?: string;
  NOTIFY_EMAIL_TO?: string;
  NOTIFY_EMAIL_FROM?: string;
  UPLOAD_MODE?: string;
  UPLOAD_MAX_FILES?: string;
  UPLOAD_MAX_BYTES?: string;
  UPLOAD_MAX_PIXELS?: string;
  UPLOAD_MAX_DIMENSION?: string;
  IMAGES?: unknown;
  SCANNER_URL?: string;
  SCANNER_SECRET?: string;
  TURNSTILE_SECRET?: string;
  HASH_SALT?: string;
  LEAD_WEBHOOK_URL?: string;
  LEAD_WEBHOOK_SECRET?: string;
  ALERT_WEBHOOK_URL?: string;
  BREVO_API_KEY?: string;
  PREVIEW_LIVE_EMAIL?: string;
  TEST_RECIPIENTS?: string;
  LEAD_RATE_LIMITER?: unknown;
  UPLOADS?: unknown;
};

/** Cloudflare's published Turnstile test keys (site keys and secrets): always pass, always fail, or force a challenge. */
export const isTurnstileTestKey = (k: string | undefined) => Boolean(k && /^[123]x0{20,}[A-F]{2}$/.test(k.trim()));

const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function readConfig(env: ConfigEnv): WorkerConfig {
  const problems: ConfigProblem[] = [];
  const p = (code: string, message: string) => problems.push({ code, message });
  const production = env.DEPLOYMENT_ENV === "production";

  if (!env.SITE_ID) p("site_id_missing", "SITE_ID var is not set.");
  if (!["production", "preview", "development"].includes(env.DEPLOYMENT_ENV)) p("env_invalid", `DEPLOYMENT_ENV must be production, preview or development (got "${env.DEPLOYMENT_ENV}").`);
  const allowedHosts = list(env.ALLOWED_ORIGINS);
  if (!allowedHosts.length) p("origins_missing", "ALLOWED_ORIGINS is empty; every form submission would be rejected.");

  const destinations = list(env.REQUIRED_DESTINATIONS).filter((d): d is DestinationName => {
    const ok = (DestinationNames as readonly string[]).includes(d);
    if (!ok) p("destination_unknown", `Unknown destination "${d}" in REQUIRED_DESTINATIONS.`);
    return ok;
  });
  if (!destinations.some((d) => d !== "email:ack")) p("no_business_destination", "No destination notifies the business (need email:internal and/or webhook).");

  let ack: AckTemplate | undefined;
  if (destinations.includes("email:ack")) {
    try {
      ack = AckTemplateSchema.parse(JSON.parse(env.ACK_TEMPLATE ?? "null"));
    } catch {
      p("ack_template_invalid", "email:ack is required but ACK_TEMPLATE is missing or invalid.");
    }
  }

  const retentionDays = Number(env.RETENTION_DAYS ?? "730");
  if (!Number.isInteger(retentionDays) || retentionDays < 1) p("retention_invalid", "RETENTION_DAYS must be a positive integer.");

  if (production) {
    if (!env.TURNSTILE_SECRET) p("turnstile_missing", "TURNSTILE_SECRET is not set; production forms fail closed.");
    else if (isTurnstileTestKey(env.TURNSTILE_SECRET)) p("turnstile_test_key", "TURNSTILE_SECRET is a Cloudflare test key; production refuses it and forms fail closed until a real secret is set.");
    if (!env.HASH_SALT) p("hash_salt_missing", "HASH_SALT is not set (IP hashing and acknowledgment throttling).");
    if (!env.ALERT_WEBHOOK_URL) p("alerts_missing", "ALERT_WEBHOOK_URL is not set; delivery failures would only appear in logs.");
    const emailNeeded = destinations.includes("email:internal") || destinations.includes("email:ack");
    if (emailNeeded && !env.BREVO_API_KEY) p("email_key_missing", "BREVO_API_KEY is not set but an email destination is required.");
    if (emailNeeded && !env.NOTIFY_EMAIL_FROM) p("email_from_missing", "NOTIFY_EMAIL_FROM is not set.");
    if (destinations.includes("email:internal") && !env.NOTIFY_EMAIL_TO) p("email_to_missing", "NOTIFY_EMAIL_TO is not set.");
    if (destinations.includes("webhook") && (!env.LEAD_WEBHOOK_URL || !env.LEAD_WEBHOOK_SECRET)) p("webhook_missing", "LEAD_WEBHOOK_URL and LEAD_WEBHOOK_SECRET are required for the webhook destination.");
    if (!env.LEAD_RATE_LIMITER) p("rate_limiter_missing", "LEAD_RATE_LIMITER binding is missing.");
  }

  let liveEmailRecipients: string[] | undefined;
  if (env.PREVIEW_LIVE_EMAIL === "true") {
    if (production) p("live_email_in_production", "PREVIEW_LIVE_EMAIL is a preview-only setting and is ignored in production.");
    else {
      liveEmailRecipients = list(env.TEST_RECIPIENTS).map((a) => a.toLowerCase());
      if (!liveEmailRecipients.length) p("test_recipients_missing", "PREVIEW_LIVE_EMAIL is on but TEST_RECIPIENTS is empty; no real email will be sent.");
      if (!env.BREVO_API_KEY || !env.NOTIFY_EMAIL_FROM) p("live_email_unconfigured", "PREVIEW_LIVE_EMAIL needs BREVO_API_KEY and NOTIFY_EMAIL_FROM.");
      const outside = list(env.NOTIFY_EMAIL_TO).filter((a) => !liveEmailRecipients!.includes(a.toLowerCase()));
      if (outside.length) p("notify_not_authorized", `NOTIFY_EMAIL_TO includes addresses that are not in TEST_RECIPIENTS (${outside.length}); internal notifications are held back.`);
    }
  }

  const mode = (env.UPLOAD_MODE ?? "disabled") as WorkerConfig["uploads"]["mode"];
  if (!["disabled", "images", "documents"].includes(mode)) p("upload_mode_invalid", `UPLOAD_MODE must be disabled, images or documents (got "${env.UPLOAD_MODE}").`);
  const uploadsOn = mode === "images" || mode === "documents";
  const scanner = Boolean(env.SCANNER_URL && env.SCANNER_SECRET);
  if (uploadsOn && !env.UPLOADS) p("uploads_bucket_missing", "Uploads are enabled but the UPLOADS R2 binding is missing.");
  if (uploadsOn && !env.HASH_SALT) p("uploads_signing_missing", "Uploads need HASH_SALT to sign file links.");
  if (uploadsOn && production && !env.IMAGES) p("images_binding_missing", "Production image uploads require the IMAGES binding (decode + re-encode). Uploads are refused until it is configured.");
  if (mode === "documents" && production && !scanner) p("scanner_missing", "Document uploads require a configured malware scanner (SCANNER_URL + SCANNER_SECRET). Documents are refused until it is configured.");

  return {
    siteId: env.SITE_ID,
    production,
    allowedHosts,
    retentionDays: retentionDays > 0 ? retentionDays : 730,
    gonePaths: list(env.GONE_PATHS),
    destinations,
    ack,
    liveEmailRecipients,
    uploads: {
      mode: uploadsOn ? mode : "disabled",
      enabled: uploadsOn && Boolean(env.UPLOADS),
      maxFiles: Number(env.UPLOAD_MAX_FILES ?? 5),
      maxBytes: Number(env.UPLOAD_MAX_BYTES ?? 10 * 1024 * 1024),
      maxPixels: Number(env.UPLOAD_MAX_PIXELS ?? 40_000_000),
      maxDimension: Number(env.UPLOAD_MAX_DIMENSION ?? 8000),
      scanner,
    },
    problems,
  };
}
