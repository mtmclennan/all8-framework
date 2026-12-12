import type { NormalizedLead } from "../../src/lib/forms/schema";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Private R2 bucket for optional uploads. Never bound to a public domain. */
  UPLOADS?: R2Bucket;
  /** Cloudflare Rate Limiting binding. Required in production. */
  LEAD_RATE_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  SITE_ID: string;
  /** "production" | "preview" | "development". Only production delivers to real recipients. */
  DEPLOYMENT_ENV: string;
  /** Comma-separated hostnames allowed to POST (Origin check). */
  ALLOWED_ORIGINS: string;
  /** Comma-separated destinations that must receive every lead: email:internal, email:ack, webhook. */
  REQUIRED_DESTINATIONS?: string;
  RETENTION_DAYS?: string;
  GONE_PATHS?: string;
  /** JSON AckTemplate (generated from site.json forms.acknowledgment). */
  ACK_TEMPLATE?: string;
  /** JSON { definitions, services } generated from site.json forms (server-side field rules). */
  FORM_DEFINITIONS?: string;
  NOTIFY_EMAIL_TO?: string;
  NOTIFY_EMAIL_FROM?: string;
  BUSINESS_NAME?: string;
  /** disabled | images | documents */
  UPLOAD_MODE?: string;
  UPLOAD_MAX_FILES?: string;
  UPLOAD_MAX_BYTES?: string;
  UPLOAD_MAX_PIXELS?: string;
  UPLOAD_MAX_DIMENSION?: string;
  /** Cloudflare Images binding: decode + re-encode uploaded images. Required for production image uploads. */
  IMAGES?: import("./images").ImagesBinding;
  /** Malware scanner endpoint for document uploads (see scanner.ts). */
  SCANNER_URL?: string;
  // secrets (wrangler secret put)
  TURNSTILE_SECRET?: string;
  HASH_SALT?: string;
  LEAD_WEBHOOK_URL?: string;
  LEAD_WEBHOOK_SECRET?: string;
  ALERT_WEBHOOK_URL?: string;
  BREVO_API_KEY?: string;
  PREVIEW_LIVE_EMAIL?: string;
  TEST_RECIPIENTS?: string;
  HEALTH_TOKEN?: string;
  SCANNER_SECRET?: string;
}

/**
 * ok: the provider ACCEPTED the request (not proof of delivery to an inbox).
 * providerRef: the provider's id for later reconciliation (e.g. Brevo messageId).
 */
export type DeliveryResult = { ok: true; note?: string; providerRef?: string } | { ok: false; retryable: boolean; error: string };

/**
 * A destination for captured leads (email notification, CRM, webhook…).
 * Delivery is at-least-once: a delivery whose result was lost (timeout,
 * crashed runner) is retried. Adapters must pass `idempotencyKey` to
 * providers that support it so a retry cannot create a duplicate record.
 */
export interface LeadAdapter {
  readonly name: string;
  /** idempotencyKey is a UUID stored with the outbox row and identical on every retry of that row. */
  deliver(lead: NormalizedLead, ctx: { idempotencyKey: string }): Promise<DeliveryResult>;
}
