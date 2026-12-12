/**
 * SQL for the operations CLI (scripts/ops.ts). Values interpolated here are
 * restricted to validated UUIDs, known destination names and ISO dates, because
 * `wrangler d1 execute` does not support bound parameters.
 */
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const DEST = /^(email:internal|email:ack|webhook)$/;
const DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;

export function assertUuid(v: string): string {
  if (!UUID.test(v)) throw new Error(`Not a lead id: ${v}`);
  return v;
}
export function assertDestination(v: string): string {
  if (!DEST.test(v)) throw new Error(`Unknown destination: ${v}`);
  return v;
}
export function assertDate(v: string): string {
  if (!DATE.test(v)) throw new Error(`Not an ISO date: ${v}`);
  return v;
}

export const Q = {
  status: `SELECT destination, status, COUNT(*) AS n, MIN(next_attempt_at) AS oldest_next FROM outbox GROUP BY destination, status ORDER BY destination, status`,
  pendingAge: `SELECT COUNT(*) AS pending, MIN(l.received_at) AS oldest_received FROM outbox o JOIN leads l ON l.id = o.lead_id WHERE o.status IN ('pending','delivering')`,
  failed: (limit: number) =>
    `SELECT o.lead_id, o.destination, o.attempts, o.last_error, o.last_attempt_at, l.received_at, l.form_type FROM outbox o JOIN leads l ON l.id = o.lead_id WHERE o.status = 'failed' ORDER BY l.received_at DESC LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`,
  show: (id: string) => `SELECT id, form_type, received_at, purge_after, payload FROM leads WHERE id = '${assertUuid(id)}'`,
  showOutbox: (id: string) => `SELECT id, destination, status, attempts, next_attempt_at, last_attempt_at, last_error, provider_ref, provider_status, idempotency_key FROM outbox WHERE lead_id = '${assertUuid(id)}'`,
  /**
   * Erases one lead on request (access/erasure requests, test data). Uploads are
   * removed by the next cron run once their lead no longer exists (orphan cleanup).
   * The ack_log row holds only a salted hash and expires after 7 days; it is removed too.
   */
  erase: (id: string) => {
    const v = assertUuid(id);
    return [
      `DELETE FROM outbox_attempts WHERE lead_id = '${v}'`,
      `DELETE FROM outbox WHERE lead_id = '${v}'`,
      `DELETE FROM ack_log WHERE lead_id = '${v}'`,
      `DELETE FROM leads WHERE id = '${v}'`,
      "SELECT changes() AS erased",
    ];
  },
  showAttempts: (id: string) => `SELECT destination, attempt, at, outcome, error, provider_ref FROM outbox_attempts WHERE lead_id = '${assertUuid(id)}' ORDER BY id`,
  /**
   * Replay: back to pending, due now, attempts reset so the full retry
   * schedule applies again. A NEW idempotency key is issued on purpose: an
   * operator replay is a deliberate re-send, not a retry of the old request.
   */
  replay: (opts: { leadId?: string; destination?: string; allFailed?: boolean; resend?: boolean }) => {
    // Delivered rows are only re-sent deliberately: one lead, one destination, --resend
    // (for example after `reconcile` shows the provider bounced or blocked the email).
    if (opts.resend && (!opts.leadId || !opts.destination || opts.allFailed)) throw new Error("--resend needs one lead id and --destination");
    const where = [opts.allFailed ? "status = 'failed'" : opts.resend ? "status IN ('failed','pending','delivered')" : "status IN ('failed','pending')"];
    if (opts.leadId) where.push(`lead_id = '${assertUuid(opts.leadId)}'`);
    if (opts.destination) where.push(`destination = '${assertDestination(opts.destination)}'`);
    if (!opts.leadId && !opts.allFailed) throw new Error("replay needs a lead id or --all-failed");
    const w = where.join(" AND ");
    return [
      `INSERT INTO outbox_attempts (outbox_id, lead_id, destination, attempt, at, outcome) SELECT id, lead_id, destination, attempts, strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'manual_replay' FROM outbox WHERE ${w}`,
      `UPDATE outbox SET status = 'pending', attempts = 0, next_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), lease_until = NULL, claim_token = NULL, idempotency_key = lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))) WHERE ${w}`,
      "SELECT changes() AS requeued",
    ];
  },
  exportLeads: (since?: string) => `SELECT id, received_at, form_type, payload FROM leads${since ? ` WHERE received_at >= '${assertDate(since)}'` : ""} ORDER BY received_at`,
  acceptedEmails: `SELECT id, lead_id, destination, provider_ref FROM outbox WHERE status = 'delivered' AND destination LIKE 'email:%' AND provider_ref IS NOT NULL AND (provider_status IS NULL OR provider_status = 'accepted') LIMIT 100`,
  setProviderStatus: (outboxId: number, status: string) => {
    if (!/^(accepted|delivered|bounced|blocked|spam|deferred|unknown)$/.test(status)) throw new Error("bad status");
    return `UPDATE outbox SET provider_status = '${status}' WHERE id = ${Math.floor(outboxId)}`;
  },
};

/** CSV export with formula-injection protection (cells starting with = + - @ are prefixed). */
export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]!);
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}

/** Flattens a stored lead payload into export columns. */
export function flattenLead(row: { id: string; received_at: string; form_type: string; payload: string }): Record<string, unknown> {
  const p = JSON.parse(row.payload) as { contact?: Record<string, unknown>; request?: Record<string, unknown>; attribution?: { lastTouch?: Record<string, unknown>; campaignId?: string; landingPage?: string; variant?: string }; details?: Record<string, string>; uploads?: string[] };
  return {
    id: row.id,
    received_at: row.received_at,
    form_type: row.form_type,
    name: p.contact?.name,
    company: p.contact?.company,
    email: p.contact?.email,
    phone: p.contact?.phone,
    service: p.request?.service,
    site_location: p.request?.siteLocation,
    timing: p.request?.timing,
    message: p.request?.message,
    source: p.attribution?.lastTouch?.source,
    medium: p.attribution?.lastTouch?.medium,
    campaign: p.attribution?.lastTouch?.campaign ?? p.attribution?.campaignId,
    landing_page: p.attribution?.landingPage,
    variant: p.attribution?.variant,
    details: p.details && Object.keys(p.details).length ? JSON.stringify(p.details) : "",
    attachments: p.uploads?.length ?? 0,
  };
}
