import { checkAgainstDefinition, FormDefinitionsSchema, resolveForm } from "../../src/lib/forms/definitions";
import type { NormalizedLead } from "../../src/lib/forms/schema";
import { ackAdapter, internalNotifyAdapter } from "./adapters/brevo";
import { logAdapter } from "./adapters/log";
import { turnstileVerifier } from "./turnstile";
import { webhookAdapter } from "./adapters/webhook";
import { readConfig, type WorkerConfig } from "../../src/lib/deploy/runtime.ts";
import { safeEqual, sha256Hex } from "./crypto";
import { handleSubmission, processOutbox, type PipelineDeps } from "./pipeline";
import { d1Store, type LeadStore } from "./store";
import type { Env, LeadAdapter } from "./types";
import { httpScanner } from "./scanner";
import { acceptUpload, isUuid, readyKey, scanQuarantined, signFileUrl, uploadStates, verifyFileSignature, verifyUploads } from "./uploads";

/**
 * One Worker serves the static site (env.ASSETS) and the dynamic endpoints.
 * Only /api/* (and configured 410 paths) run Worker code first; pages are
 * served straight from the CDN.
 */
const FILE_LINK_DAYS = 14;
/** Delivery of a lead with documents waits this long for scans before sending without them. */
const SCAN_WAIT_MINUTES = 15;

/** Signed links for files that are ready; quarantined files are listed as pending, never linked. */
function fileLinks(env: Env, origin: string) {
  return async (lead: NormalizedLead) => {
    if (!lead.uploads.length || !env.HASH_SALT || !env.UPLOADS) return [];
    const exp = Date.now() + FILE_LINK_DAYS * 86_400_000;
    const states = await uploadStates(env.UPLOADS, lead.id, lead.uploads);
    return Promise.all(
      states.map((st) =>
        st.stage === "ready" ? signFileUrl(origin, env.HASH_SALT!, lead.id, st.id, exp) : Promise.resolve(st.stage === "quarantine" ? `(attachment ${st.id.slice(0, 8)} is awaiting a security scan and will not be shared until it passes)` : `(attachment ${st.id.slice(0, 8)} was removed)`),
      ),
    );
  };
}

/** Holds delivery briefly while a lead's documents are still being scanned, so the notification can include them. */
function awaitScans(adapter: LeadAdapter, env: Env): LeadAdapter {
  return {
    name: adapter.name,
    async deliver(lead, ctx) {
      if (env.UPLOADS && lead.uploads.length) {
        const pending = (await uploadStates(env.UPLOADS, lead.id, lead.uploads)).some((s) => s.stage === "quarantine");
        const ageMin = (Date.now() - Date.parse(lead.receivedAt)) / 60_000;
        if (pending && ageMin < SCAN_WAIT_MINUTES) return { ok: false, retryable: true, error: "awaiting_scan" };
      }
      return adapter.deliver(lead, ctx);
    },
  };
}

export function buildAdapters(env: Env, config: WorkerConfig, store: LeadStore, origin: string): Map<string, LeadAdapter> {
  const map = new Map<string, LeadAdapter>();
  const allow = config.liveEmailRecipients;
  for (const d of config.destinations) {
    // Preview/development: everything is simulated, except email when a preview opts into
    // live email — then real sends go ONLY to TEST_RECIPIENTS (see restrictRecipients).
    if (!config.production && !(allow?.length && d.startsWith("email:"))) {
      map.set(d, logAdapter(d, env.DEPLOYMENT_ENV));
      continue;
    }
    // Production: a destination without credentials gets NO adapter. Its outbox
    // rows stay pending ("not_configured"), alerts fire, and delivery resumes
    // automatically once the secret is set. Never a silent simulated success.
    const business = env.BUSINESS_NAME ?? config.siteId;
    if (d === "email:internal" && env.BREVO_API_KEY && env.NOTIFY_EMAIL_TO && env.NOTIFY_EMAIL_FROM) {
      map.set(d, internalNotifyAdapter({ apiKey: env.BREVO_API_KEY, to: env.NOTIFY_EMAIL_TO, from: env.NOTIFY_EMAIL_FROM, businessName: business, fileLinks: fileLinks(env, origin) }));
    }
    if (d === "webhook" && env.LEAD_WEBHOOK_URL && env.LEAD_WEBHOOK_SECRET) {
      map.set(d, webhookAdapter(env.LEAD_WEBHOOK_URL, env.LEAD_WEBHOOK_SECRET, { fileLinks: fileLinks(env, origin) }));
    }
    if (d === "email:ack" && env.BREVO_API_KEY && env.NOTIFY_EMAIL_FROM && config.ack && env.HASH_SALT) {
      const template = config.ack;
      map.set(d, ackAdapter({
        apiKey: env.BREVO_API_KEY,
        from: env.NOTIFY_EMAIL_FROM,
        replyTo: env.NOTIFY_EMAIL_TO?.split(",")[0]?.trim() || env.NOTIFY_EMAIL_FROM,
        businessName: business,
        template,
        reserve: async (lead) => store.reserveAck(await sha256Hex(`${env.HASH_SALT}:ack:${lead.contact.email!.toLowerCase()}`), lead.id, new Date().toISOString(), template.maxPerRecipientPerDay),
      }));
    }
  }
  if (!config.production && allow?.length) for (const [k, a] of map) if (k.startsWith("email:")) map.set(k, restrictRecipients(a, allow, k === "email:internal" ? env.NOTIFY_EMAIL_TO : undefined));
  if (config.uploads.mode === "documents") for (const [k, a] of map) map.set(k, awaitScans(a, env));
  return map;
}

/**
 * Preview live-email guard: a send happens only if every recipient is an
 * authorized test address. Anything else is recorded as skipped, never sent.
 */
export function restrictRecipients(adapter: LeadAdapter, allow: string[], internalTo?: string): LeadAdapter {
  const ok = (a?: string | null) => Boolean(a && allow.includes(a.trim().toLowerCase()));
  return {
    name: adapter.name,
    async deliver(lead, ctx) {
      const recipients = internalTo !== undefined ? internalTo.split(",").map((s) => s.trim()).filter(Boolean) : [lead.contact.email ?? ""];
      if (!recipients.length || !recipients.every(ok)) {
        console.log(JSON.stringify({ event: "preview_email_withheld", destination: adapter.name, leadId: lead.id }));
        return { ok: true, note: "withheld_unauthorized_recipient" };
      }
      return adapter.deliver(lead, ctx);
    },
  };
}

async function sendAlert(env: Env, message: string) {
  console.error(JSON.stringify({ event: "alert", message }));
  // Alerts go to a webhook (Slack/Teams/Discord/ntfy…), deliberately not through the email provider.
  if (!env.ALERT_WEBHOOK_URL || env.DEPLOYMENT_ENV === "development") return;
  if (env.DEPLOYMENT_ENV !== "production") message = `[${env.DEPLOYMENT_ENV}] ${message}`;
  try {
    await fetch(env.ALERT_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: message }), signal: AbortSignal.timeout(5000) });
  } catch {
    /* alerting must never throw */
  }
}

function formValidator(env: Env) {
  let parsed: { definitions: unknown; services: string[] } = { definitions: {}, services: [] };
  try {
    parsed = JSON.parse(env.FORM_DEFINITIONS ?? "{}") as typeof parsed;
  } catch {
    /* reported by preflight */
  }
  const defs = FormDefinitionsSchema.parse(parsed.definitions ?? {});
  const services = parsed.services?.length ? parsed.services : undefined;
  return (lead: NormalizedLead) => checkAgainstDefinition(lead, resolveForm(lead.formType, defs), services);
}

function deps(env: Env, ctx: ExecutionContext, origin: string): PipelineDeps {
  const config = readConfig(env);
  const store = d1Store(env.DB);
  const salt = env.HASH_SALT ?? "dev-salt";
  return {
    config,
    store,
    adapters: buildAdapters(env, config, store, origin),
    now: () => new Date(),
    sha256: (s) => sha256Hex(`${salt}:${s}`),
    validateFields: formValidator(env),
    rateLimit: env.LEAD_RATE_LIMITER ? async (ip) => (await env.LEAD_RATE_LIMITER!.limit({ key: `lead:${ip}` })).success : undefined,
    verifyTurnstile: turnstileVerifier({ secret: env.TURNSTILE_SECRET, production: config.production, allowedHosts: config.allowedHosts }),
    verifyUploads: env.UPLOADS ? (sid, ids) => verifyUploads(env.UPLOADS!, sid, ids) : undefined,
    alert: (m) => sendAlert(env, m),
    defer: (task) => ctx.waitUntil(task()),
  };
}

/** A pending delivery older than this is reported unhealthy and alerted. */
const PENDING_ALERT_MINUTES = 60;

async function deliveryHealth(db: D1Database) {
  const r = await db
    .prepare("SELECT (SELECT MIN(created) FROM (SELECT l.received_at AS created FROM outbox o JOIN leads l ON l.id = o.lead_id WHERE o.status IN ('pending','delivering'))) AS oldest, (SELECT COUNT(*) FROM outbox WHERE status = 'failed') AS failed, (SELECT COUNT(*) FROM outbox WHERE status IN ('pending','delivering')) AS pending")
    .first<{ oldest: string | null; failed: number; pending: number }>();
  const oldest = r?.oldest ? Math.round((Date.now() - Date.parse(r.oldest)) / 60_000) : null;
  return { pending: r?.pending ?? 0, failed: r?.failed ?? 0, oldestPendingMinutes: oldest };
}

const respond = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff", ...extra } });

function originAllowed(request: Request, config: WorkerConfig) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return config.allowedHosts.includes(new URL(origin).host);
  } catch {
    return false;
  }
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const config = readConfig(env);

    if (url.pathname === "/api/health") {
      const token = request.headers.get("x-health-token") ?? "";
      const detailed = env.HEALTH_TOKEN && safeEqual(token, env.HEALTH_TOKEN);
      if (!detailed) return respond(config.problems.length ? 503 : 200, { ok: !config.problems.length });
      // Detailed health for an external monitor (independent of the email provider).
      const q = await deliveryHealth(env.DB);
      const stale = q.oldestPendingMinutes !== null && q.oldestPendingMinutes > PENDING_ALERT_MINUTES;
      const ok = !config.problems.length && q.failed === 0 && !stale;
      return respond(ok ? 200 : 503, { ok, siteId: config.siteId, env: env.DEPLOYMENT_ENV, problems: config.problems, delivery: q });
    }

    if (url.pathname === "/api/leads") {
      if (request.method !== "POST") return respond(405, { ok: false }, { allow: "POST" });
      if (!originAllowed(request, config)) return respond(403, { ok: false, message: "Forbidden." });
      if (!request.headers.get("content-type")?.includes("application/json")) return respond(415, { ok: false });
      const ip = request.headers.get("cf-connecting-ip") ?? "0.0.0.0";
      const r = await handleSubmission(await request.text(), ip, deps(env, ctx, url.origin));
      return respond(r.status, r.body);
    }

    if (url.pathname === "/api/uploads") {
      if (request.method !== "POST") return respond(405, { ok: false }, { allow: "POST" });
      if (!config.uploads.enabled || !env.UPLOADS) return respond(404, { ok: false });
      if (!originAllowed(request, config)) return respond(403, { ok: false, message: "Forbidden." });
      const ip = request.headers.get("cf-connecting-ip") ?? "0.0.0.0";
      if (env.LEAD_RATE_LIMITER && !(await env.LEAD_RATE_LIMITER.limit({ key: `upload:${ip}` })).success) return respond(429, { ok: false, message: "Too many uploads." });
      const len = Number(request.headers.get("content-length") ?? "0");
      if (len > config.uploads.maxBytes + 64 * 1024) return respond(413, { ok: false, message: "File too large." });
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return respond(400, { ok: false, message: "Invalid upload." });
      }
      const r = await acceptUpload(form, {
        bucket: env.UPLOADS,
        mode: config.uploads.mode,
        limits: config.uploads,
        production: config.production,
        images: env.IMAGES,
        scanner: env.SCANNER_URL && env.SCANNER_SECRET ? httpScanner(env.SCANNER_URL, env.SCANNER_SECRET) : undefined,
        defer: (task) => ctx.waitUntil(task()),
      });
      return respond(r.status, r.body);
    }

    const file = url.pathname.match(/^\/api\/files\/([^/]+)\/([^/]+)$/);
    if (file) {
      const [, sid, uid] = file;
      if (!env.UPLOADS || !env.HASH_SALT || !isUuid(sid) || !isUuid(uid)) return respond(404, { ok: false });
      if (!(await verifyFileSignature(env.HASH_SALT, sid, uid, url.searchParams.get("exp"), url.searchParams.get("sig"), Date.now()))) return respond(403, { ok: false });
      // Only scanned/re-encoded files under uploads/ are ever served; quarantine/ never is.
      const obj = await env.UPLOADS.get(readyKey(sid, uid));
      if (!obj) return respond(404, { ok: false });
      return new Response(obj.body, {
        headers: {
          "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
          "content-disposition": obj.httpMetadata?.contentDisposition ?? "attachment",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          "x-robots-tag": "noindex",
          "content-security-policy": "default-src 'none'; sandbox",
        },
      });
    }

    if (url.pathname.startsWith("/api/")) return respond(404, { ok: false });
    // Removed pages with no replacement: 410 Gone (not a redirect to the homepage).
    if (config.gonePaths.includes(url.pathname)) {
      const page = await env.ASSETS.fetch(new Request(new URL("/404", url), request));
      return new Response(page.body, { status: 410, headers: page.headers });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const origin = `https://${readConfig(env).allowedHosts[0] ?? "localhost"}`;
    const d = deps(env, ctx, origin);
    if (d.config.problems.length && new Date(event.scheduledTime).getUTCMinutes() < 10) {
      await d.alert?.(`[${d.config.siteId}] Configuration problems: ${d.config.problems.map((p) => p.message).join(" | ")}`);
    }
    const totals = { delivered: 0, retried: 0, failed: 0, leaseLost: 0 };
    // One row per claim; the run stops starting new deliveries after 4 minutes (the next cron run continues).
    Object.assign(totals, await processOutbox(d, undefined, { maxRows: 200, budgetMs: 240_000 }));
    const health = await deliveryHealth(env.DB);
    if (new Date(event.scheduledTime).getUTCMinutes() < 10 && ((health.oldestPendingMinutes ?? 0) > PENDING_ALERT_MINUTES || health.failed > 0)) {
      await d.alert?.(`[${d.config.siteId}] Delivery attention needed: ${health.pending} pending (oldest ${health.oldestPendingMinutes ?? 0} min), ${health.failed} failed. Run: npm run ops -- status`);
    }
    const purged = await d.store.purgeExpired(new Date().toISOString());
    let orphans = 0;
    let rescanned = 0;
    if (env.UPLOADS) {
      // Retry scans for files still in quarantine (scanner outage recovery).
      if (env.SCANNER_URL && env.SCANNER_SECRET) {
        const scanner = httpScanner(env.SCANNER_URL, env.SCANNER_SECRET);
        const q = await env.UPLOADS.list({ prefix: "quarantine/", limit: 50 });
        for (const obj of q.objects) {
          await scanQuarantined(env.UPLOADS, scanner, obj.key);
          rescanned++;
        }
      }
      // Files never attached to a captured lead, or whose lead was purged by retention, are deleted after 24h.
      const cutoff = Date.now() - 86_400_000;
      for (const prefix of ["uploads/", "quarantine/"]) {
        const listing = await env.UPLOADS.list({ prefix, limit: 500 });
        for (const obj of listing.objects) {
          if (obj.uploaded.getTime() > cutoff) continue;
          const sid = obj.key.split("/")[1];
          const lead = sid ? await env.DB.prepare("SELECT 1 FROM leads WHERE id = ?").bind(sid).first() : null;
          if (!lead) {
            await env.UPLOADS.delete(obj.key);
            orphans++;
          }
        }
      }
    }
    console.log(JSON.stringify({ event: "outbox_run", ...totals, purged, orphans, rescanned }));
  },
} satisfies ExportedHandler<Env>;

export default worker;
