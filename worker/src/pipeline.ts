import { HONEYPOT_FIELD, LeadSubmissionSchema, fieldErrors, normalizeLead, type NormalizedLead } from "../../src/lib/forms/schema";
import type { WorkerConfig } from "../../src/lib/deploy/runtime.ts";
import type { LeadStore } from "./store";
import type { LeadAdapter } from "./types";

export const MAX_BODY_BYTES = 32 * 1024;
export const MAX_ATTEMPTS = 12;
/** A claim is valid for this long. Each row is claimed (and its lease checked) immediately before its provider call. */
export const LEASE_SECONDS = 120;
/** Upper bound on one provider call, well inside the lease, so a slow provider cannot outlive its claim. */
export const DELIVERY_TIMEOUT_MS = 25_000;
/** Stop starting new deliveries after this long in one run (the next run continues). */
export const RUN_BUDGET_MS = 20_000;

export type PipelineDeps = {
  config: WorkerConfig;
  store: LeadStore;
  adapters: Map<string, LeadAdapter>;
  now: () => Date;
  sha256: (s: string) => Promise<string>;
  verifyTurnstile?: (token: string | undefined, ip: string) => Promise<boolean>;
  rateLimit?: (key: string) => Promise<boolean>;
  /** Extra validation for configurable form fields (returns field errors). */
  validateFields?: (lead: NormalizedLead) => Record<string, string>;
  /** Verifies upload tokens belong to this submission. Returns invalid ids. */
  verifyUploads?: (submissionId: string, ids: string[]) => Promise<string[]>;
  alert?: (message: string) => Promise<void>;
  /** Schedule background work after the response (ctx.waitUntil). Takes a thunk so callers can decline to run it. */
  defer: (task: () => Promise<unknown>) => void;
  randomId?: () => string;
};

export type PipelineResult = { status: number; body: Record<string, unknown> };
const json = (status: number, body: Record<string, unknown>): PipelineResult => ({ status, body });

/** Stable content hash: what the visitor asked for, excluding volatile fields (tokens, timestamps). */
export function payloadFingerprint(lead: NormalizedLead): string {
  const { contact, request, formType, details, uploads } = lead;
  return JSON.stringify({ formType, contact, request, details, uploads });
}

export function destinationsFor(lead: NormalizedLead, config: WorkerConfig): string[] {
  return config.destinations.filter((d) => d !== "email:ack" || Boolean(lead.contact.email && config.ack));
}

/**
 * Lead intake, in order: size → JSON → honeypot → schema → configured fields →
 * rate limit → Turnstile → uploads → durable insert (idempotent) → acknowledge
 * → deliveries in the background. The visitor sees success only after the
 * insert succeeds. Configuration problems never block capture (except missing
 * spam protection, which fails closed); they are alerted on every lead.
 */
export async function handleSubmission(raw: string, ip: string, deps: PipelineDeps): Promise<PipelineResult> {
  const { config } = deps;
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json(413, { ok: false, message: "Request too large." });
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return json(400, { ok: false, message: "Invalid request." });
  }
  const hp = (data as Record<string, unknown> | null)?.[HONEYPOT_FIELD];
  if (typeof hp === "string" && hp.trim() !== "") {
    console.warn(JSON.stringify({ event: "lead_rejected", reason: "honeypot" }));
    return json(200, { ok: true, captured: false });
  }
  const parsed = LeadSubmissionSchema.safeParse(data);
  if (!parsed.success) return json(400, { ok: false, fieldErrors: fieldErrors(parsed.error), message: "Please check the highlighted fields." });

  const receivedAt = deps.now();
  const lead = normalizeLead(parsed.data, config.siteId, receivedAt);
  const extraErrors = deps.validateFields?.(lead) ?? {};
  if (Object.keys(extraErrors).length) return json(400, { ok: false, fieldErrors: extraErrors, message: "Please check the highlighted fields." });

  if (deps.rateLimit && !(await deps.rateLimit(ip))) {
    console.warn(JSON.stringify({ event: "lead_rejected", reason: "rate_limit" }));
    return json(429, { ok: false, message: "Too many requests." });
  }
  if (deps.verifyTurnstile) {
    let human = false;
    try {
      human = await deps.verifyTurnstile(parsed.data.turnstileToken, ip);
    } catch {
      return json(503, { ok: false, message: "Verification is unavailable right now." });
    }
    if (!human) return json(403, { ok: false, message: "We couldn't verify the request. Please try again." });
  } else if (config.production) {
    await deps.alert?.(`[${config.siteId}] Lead rejected: TURNSTILE_SECRET is not configured in production.`);
    return json(503, { ok: false, message: "The form is temporarily unavailable." });
  }
  if (lead.uploads.length) {
    if (!config.uploads.enabled || !deps.verifyUploads) return json(400, { ok: false, fieldErrors: { uploads: "File uploads are not available on this form." } });
    const bad = await deps.verifyUploads(lead.id, lead.uploads);
    if (bad.length) return json(400, { ok: false, fieldErrors: { uploads: "One or more files could not be attached. Please upload them again." } });
  }

  const purgeAfter = new Date(receivedAt.getTime() + config.retentionDays * 86_400_000).toISOString();
  const hash = await deps.sha256(payloadFingerprint(lead));
  let result: Awaited<ReturnType<LeadStore["insertLead"]>>;
  try {
    result = await deps.store.insertLead(lead, hash, destinationsFor(lead, config), { ipHash: config.production ? await deps.sha256(`ip:${ip}`) : undefined, purgeAfter });
  } catch (e) {
    console.error(JSON.stringify({ event: "lead_store_failed", error: e instanceof Error ? e.message : "unknown" }));
    await deps.alert?.(`[${config.siteId}] A lead could NOT be stored. The visitor was shown the fallback phone/email.`);
    return json(500, { ok: false, message: "We couldn't save your request." });
  }
  if (result === "conflict") {
    console.warn(JSON.stringify({ event: "lead_conflict", leadId: lead.id }));
    return json(409, { ok: false, message: "This request was already sent with different details. Please reload the page and try again." });
  }
  if (result === "inserted") {
    if (config.problems.length) {
      deps.defer(async () => deps.alert?.(`[${config.siteId}] Lead ${lead.id} stored, but configuration problems will delay delivery: ${config.problems.map((p) => p.code).join(", ")}`));
    }
    deps.defer(() => processOutbox(deps, lead.id));
  }
  console.log(JSON.stringify({ event: result === "inserted" ? "lead_captured" : "lead_duplicate", leadId: lead.id, formType: lead.formType }));
  return json(200, { ok: true, captured: true, submissionId: lead.id, duplicate: result === "duplicate" });
}

export const backoffMinutes = (attempt: number) => Math.min(2 ** attempt, 360);

/**
 * Delivers due outbox rows, ONE ROW PER CLAIM. Safe to run concurrently
 * (cron + post-capture + a stray retry):
 *
 * - A row is claimed only when its delivery is about to start, so time spent on
 *   earlier rows never eats into a later row's lease.
 * - Ownership is re-verified (and the lease renewed) immediately before the
 *   provider call; a runner that lost the row does not call the provider.
 * - The provider call is bounded by DELIVERY_TIMEOUT_MS (< lease), so a hung
 *   request cannot hold a row past its lease in normal operation.
 * - Results are recorded only while the claim token still matches.
 *
 * Delivery remains AT-LEAST-ONCE: if a runner dies or times out after the
 * provider accepted a message, the row is retried (same idempotency key, which
 * Brevo deduplicates for 30 minutes). Exactly-once is not claimed.
 */
export async function processOutbox(
  deps: Pick<PipelineDeps, "store" | "adapters" | "now" | "alert" | "config" | "randomId">,
  leadId?: string,
  opts: { maxRows?: number; budgetMs?: number; deliveryTimeoutMs?: number } = {},
): Promise<{ delivered: number; retried: number; failed: number; leaseLost: number }> {
  const result = { delivered: 0, retried: 0, failed: 0, leaseLost: 0 };
  const maxRows = opts.maxRows ?? 25;
  const budget = opts.budgetMs ?? RUN_BUDGET_MS;
  const timeoutMs = opts.deliveryTimeoutMs ?? DELIVERY_TIMEOUT_MS;
  const started = deps.now().getTime();
  const lease = (from: Date) => new Date(from.getTime() + LEASE_SECONDS * 1000).toISOString();

  for (let n = 0; n < maxRows; n++) {
    if (deps.now().getTime() - started > budget) break;
    const claimAt = deps.now();
    const token = deps.randomId?.() ?? crypto.randomUUID();
    const [row] = await deps.store.claimDue({ now: claimAt.toISOString(), leaseUntil: lease(claimAt), token, limit: 1, leadId });
    if (!row) break;

    // Verify we still own the row and renew its lease right before the provider call.
    const callAt = deps.now();
    if (!(await deps.store.renew(row.id, row.claim_token, callAt.toISOString(), lease(callAt)))) {
      result.leaseLost++;
      console.warn(JSON.stringify({ event: "outbox_lease_lost_before_send", outboxId: row.id, destination: row.destination }));
      continue;
    }

    const adapter = deps.adapters.get(row.destination);
    let outcome: Awaited<ReturnType<LeadAdapter["deliver"]>>;
    try {
      outcome = adapter
        ? await withTimeout(adapter.deliver(JSON.parse(row.payload) as NormalizedLead, { idempotencyKey: row.idempotency_key }), timeoutMs)
        : { ok: false, retryable: true, error: "not_configured" };
    } catch (e) {
      outcome = { ok: false, retryable: true, error: e instanceof Error ? e.message : "adapter_threw" };
    }
    const at = deps.now();
    let held: boolean;
    if (outcome.ok) {
      held = await deps.store.complete(row.id, row.claim_token, at.toISOString(), outcome.providerRef, outcome.note);
      if (held) result.delivered++;
    } else if (outcome.retryable && row.attempts < MAX_ATTEMPTS) {
      held = await deps.store.retryLater(row.id, row.claim_token, new Date(at.getTime() + backoffMinutes(row.attempts) * 60_000).toISOString(), outcome.error, at.toISOString());
      if (held) result.retried++;
    } else {
      held = await deps.store.fail(row.id, row.claim_token, outcome.error, at.toISOString());
      if (held) {
        result.failed++;
        await deps.alert?.(`[${deps.config.siteId}] Delivery of lead ${row.lead_id} to ${row.destination} FAILED after ${row.attempts} attempt(s): ${outcome.error}. The lead is stored; follow up manually.`);
      }
    }
    if (!held) {
      result.leaseLost++;
      console.warn(JSON.stringify({ event: "outbox_lease_lost", outboxId: row.id, destination: row.destination }));
    }
  }
  return result;
}

/** Resolves to a retryable "timeout_unconfirmed" outcome if the provider call takes too long (it may still have been accepted). */
function withTimeout<T extends { ok: boolean }>(p: Promise<T>, ms: number): Promise<T | { ok: false; retryable: true; error: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ ok: false; retryable: true; error: string }>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, retryable: true, error: "timeout_unconfirmed" }), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
