import type { NormalizedLead } from "../../src/lib/forms/schema";

export type ClaimedRow = { id: number; lead_id: string; destination: string; attempts: number; claim_token: string; idempotency_key: string; payload: string };
export type InsertResult = "inserted" | "duplicate" | "conflict";

export interface LeadStore {
  /**
   * Atomically inserts the lead and its outbox rows. Idempotent on lead.id:
   * the same id with the same content → "duplicate"; with different content → "conflict".
   */
  insertLead(lead: NormalizedLead, payloadHash: string, destinations: string[], meta: { ipHash?: string; purgeAfter: string }): Promise<InsertResult>;
  /**
   * Atomically claims up to `limit` due rows (pending and due, or delivering
   * with an expired lease), stamping each with a fresh claim token and lease.
   * A row is never handed to two runners while its lease is valid.
   */
  claimDue(opts: { now: string; leaseUntil: string; token: string; limit: number; leadId?: string }): Promise<ClaimedRow[]>;
  /**
   * Verifies the caller still owns a claimed row with an unexpired lease and
   * extends the lease. False means another runner may take (or has taken) it:
   * do not start delivery.
   */
  renew(id: number, token: string, now: string, leaseUntil: string): Promise<boolean>;
  /** Completion calls only take effect if the caller still holds the claim. Return false if the lease was lost. */
  complete(id: number, token: string, now: string, providerRef?: string, note?: string): Promise<boolean>;
  retryLater(id: number, token: string, nextAt: string, error: string, now?: string): Promise<boolean>;
  fail(id: number, token: string, error: string, now?: string): Promise<boolean>;
  /**
   * Acknowledgment throttle. True if this lead already holds a reservation
   * (a retry) or the recipient is under `maxPerDay` in the last 24h, in which
   * case a reservation is recorded.
   */
  reserveAck(recipientHash: string, leadId: string, now: string, maxPerDay: number): Promise<boolean>;
  purgeExpired(now: string): Promise<number>;
}

/** Applies a claim-token-guarded update and, if it took effect, records the attempt in the same batch. */
async function conditional(db: D1Database, id: number, token: string, sql: string, params: unknown[], outcome: string, at: string, error: string | null, providerRef?: string): Promise<boolean> {
  const [upd] = await db.batch([
    db.prepare(sql).bind(id, token, ...params),
    db
      .prepare("INSERT INTO outbox_attempts (outbox_id, lead_id, destination, attempt, at, outcome, error, provider_ref) SELECT id, lead_id, destination, attempts, ?2, ?3, ?4, ?5 FROM outbox WHERE id = ?1 AND changes() = 1")
      .bind(id, at, outcome, error ? error.slice(0, 300) : null, providerRef ?? null),
  ]);
  return (upd?.meta.changes ?? 0) === 1;
}

export function d1Store(db: D1Database): LeadStore {
  return {
    async insertLead(lead, payloadHash, destinations, meta) {
      const results = await db.batch([
        db
          .prepare("INSERT INTO leads (id, site_id, form_type, received_at, payload, payload_hash, ip_hash, purge_after) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT(id) DO NOTHING")
          .bind(lead.id, lead.siteId, lead.formType, lead.receivedAt, JSON.stringify(lead), payloadHash, meta.ipHash ?? null, meta.purgeAfter),
        // Outbox rows are only created for a lead whose stored content matches this submission.
        ...destinations.map((d) =>
          db
            .prepare("INSERT OR IGNORE INTO outbox (lead_id, destination, next_attempt_at, idempotency_key) SELECT ?1, ?2, ?3, ?5 WHERE EXISTS (SELECT 1 FROM leads WHERE id = ?1 AND payload_hash = ?4)")
            .bind(lead.id, d, lead.receivedAt, payloadHash, crypto.randomUUID()),
        ),
      ]);
      if ((results[0]?.meta.changes ?? 0) === 1) return "inserted";
      const existing = await db.prepare("SELECT payload_hash FROM leads WHERE id = ?").bind(lead.id).first<{ payload_hash: string | null }>();
      return existing?.payload_hash === payloadHash ? "duplicate" : "conflict";
    },
    async claimDue({ now, leaseUntil, token, limit, leadId }) {
      // Single UPDATE … RETURNING: atomic in SQLite/D1, so concurrent runners cannot claim the same row.
      const claimed = await db
        .prepare(
          `UPDATE outbox SET status = 'delivering', lease_until = ?1, claim_token = ?2, attempts = attempts + 1
           WHERE id IN (
             SELECT id FROM outbox
             WHERE ((status = 'pending' AND next_attempt_at <= ?3) OR (status = 'delivering' AND lease_until <= ?3))
               AND (?5 IS NULL OR lead_id = ?5)
             ORDER BY next_attempt_at LIMIT ?4)
           RETURNING id, lead_id, destination, attempts, claim_token, idempotency_key`,
        )
        .bind(leaseUntil, token, now, limit, leadId ?? null)
        .all<Omit<ClaimedRow, "payload">>();
      if (!claimed.results.length) return [];
      const ids = [...new Set(claimed.results.map((r) => r.lead_id))];
      const payloads = await db
        .prepare(`SELECT id, payload FROM leads WHERE id IN (${ids.map(() => "?").join(",")})`)
        .bind(...ids)
        .all<{ id: string; payload: string }>();
      const byId = new Map(payloads.results.map((r) => [r.id, r.payload]));
      return claimed.results.map((r) => ({ ...r, payload: byId.get(r.lead_id) ?? "null" }));
    },
    async renew(id, token, now, leaseUntil) {
      const r = await db
        .prepare("UPDATE outbox SET lease_until = ?4 WHERE id = ?1 AND claim_token = ?2 AND status = 'delivering' AND lease_until > ?3")
        .bind(id, token, now, leaseUntil)
        .run();
      return r.meta.changes === 1;
    },
    async complete(id, token, now, providerRef, note) {
      return conditional(db, id, token, "UPDATE outbox SET status = 'delivered', delivered_at = ?3, last_attempt_at = ?3, lease_until = NULL, last_error = NULL, provider_ref = ?4, provider_status = ?5 WHERE id = ?1 AND claim_token = ?2 AND status = 'delivering'", [now, providerRef ?? null, note ?? "accepted"], "delivered", now, null, providerRef);
    },
    async retryLater(id, token, nextAt, error, now = new Date().toISOString()) {
      return conditional(db, id, token, "UPDATE outbox SET status = 'pending', next_attempt_at = ?3, last_error = ?4, last_attempt_at = ?5, lease_until = NULL, claim_token = NULL WHERE id = ?1 AND claim_token = ?2 AND status = 'delivering'", [nextAt, error.slice(0, 300), now], "retry", now, error);
    },
    async fail(id, token, error, now = new Date().toISOString()) {
      return conditional(db, id, token, "UPDATE outbox SET status = 'failed', last_error = ?3, last_attempt_at = ?4, lease_until = NULL WHERE id = ?1 AND claim_token = ?2 AND status = 'delivering'", [error.slice(0, 300), now], "failed", now, error);
    },
    async reserveAck(hash, leadId, now, max) {
      const since = new Date(new Date(now).getTime() - 86_400_000).toISOString();
      const r = await db
        .prepare("INSERT OR IGNORE INTO ack_log (lead_id, recipient_hash, sent_at) SELECT ?5, ?1, ?2 WHERE (SELECT COUNT(*) FROM ack_log WHERE recipient_hash = ?1 AND sent_at > ?3) < ?4")
        .bind(hash, now, since, max, leadId)
        .run();
      if ((r.meta.changes ?? 0) === 1) return true;
      return Boolean(await db.prepare("SELECT 1 FROM ack_log WHERE lead_id = ?").bind(leadId).first());
    },
    async purgeExpired(now) {
      // Attempt history can hold provider error text, so it is purged with the lead.
      await db.prepare("DELETE FROM outbox_attempts WHERE lead_id IN (SELECT id FROM leads WHERE purge_after <= ?)").bind(now).run();
      await db.prepare("DELETE FROM outbox WHERE lead_id IN (SELECT id FROM leads WHERE purge_after <= ?)").bind(now).run();
      await db.prepare("DELETE FROM ack_log WHERE sent_at <= ?").bind(new Date(new Date(now).getTime() - 7 * 86_400_000).toISOString()).run();
      const r = await db.prepare("DELETE FROM leads WHERE purge_after <= ?").bind(now).run();
      return r.meta.changes ?? 0;
    },
  };
}

type MemRow = { id: number; lead_id: string; destination: string; attempts: number; status: "pending" | "delivering" | "delivered" | "failed"; next: string; lease?: string; token?: string; error?: string; key: string; providerRef?: string; providerStatus?: string };

/**
 * In-memory store with the same semantics (each method's critical section is
 * synchronous, which is what makes D1's single-statement updates atomic).
 */
export function memoryStore() {
  const leads = new Map<string, { lead: NormalizedLead; hash: string; purge: string }>();
  const outbox: MemRow[] = [];
  const acks: Array<{ hash: string; leadId: string; at: string }> = [];
  const attempts: Array<{ outboxId: number; attempt: number; outcome: string; error?: string }> = [];
  let seq = 1;
  const own = (id: number, token: string) => outbox.find((o) => o.id === id && o.token === token && o.status === "delivering");
  const store: LeadStore = {
    async insertLead(lead, hash, destinations, meta) {
      const existing = leads.get(lead.id);
      if (existing) return existing.hash === hash ? "duplicate" : "conflict";
      leads.set(lead.id, { lead, hash, purge: meta.purgeAfter });
      for (const d of destinations) outbox.push({ id: seq++, lead_id: lead.id, destination: d, attempts: 0, status: "pending", next: lead.receivedAt, key: crypto.randomUUID() });
      return "inserted";
    },
    async renew(id, token, now, leaseUntil) {
      const o = own(id, token);
      if (!o || (o.lease ?? "") <= now) return false;
      o.lease = leaseUntil;
      return true;
    },
    async claimDue({ now, leaseUntil, token, limit, leadId }) {
      const due = outbox
        .filter((o) => ((o.status === "pending" && o.next <= now) || (o.status === "delivering" && (o.lease ?? "") <= now)) && (!leadId || o.lead_id === leadId))
        .slice(0, limit);
      for (const o of due) Object.assign(o, { status: "delivering", lease: leaseUntil, token, attempts: o.attempts + 1 });
      return due.map((o) => ({ id: o.id, lead_id: o.lead_id, destination: o.destination, attempts: o.attempts, claim_token: token, idempotency_key: o.key, payload: JSON.stringify(leads.get(o.lead_id)?.lead ?? null) }));
    },
    async complete(id, token, now, providerRef, note) {
      const o = own(id, token);
      if (!o) return false;
      Object.assign(o, { status: "delivered", lease: undefined, error: undefined, providerRef, providerStatus: note ?? "accepted" });
      attempts.push({ outboxId: id, attempt: o.attempts, outcome: "delivered" });
      return true;
    },
    async retryLater(id, token, nextAt, error) {
      const o = own(id, token);
      if (!o) return false;
      Object.assign(o, { status: "pending", next: nextAt, error, lease: undefined, token: undefined });
      attempts.push({ outboxId: id, attempt: o.attempts, outcome: "retry", error });
      return true;
    },
    async fail(id, token, error) {
      const o = own(id, token);
      if (!o) return false;
      Object.assign(o, { status: "failed", error, lease: undefined });
      attempts.push({ outboxId: id, attempt: o.attempts, outcome: "failed", error });
      return true;
    },
    async reserveAck(hash, leadId, now, max) {
      if (acks.some((a) => a.leadId === leadId)) return true;
      const since = new Date(new Date(now).getTime() - 86_400_000).toISOString();
      if (acks.filter((a) => a.hash === hash && a.at > since).length >= max) return false;
      acks.push({ hash, leadId, at: now });
      return true;
    },
    async purgeExpired(now) {
      let n = 0;
      for (const [id, v] of leads) {
        if (v.purge <= now) {
          leads.delete(id);
          n++;
        }
      }
      return n;
    },
  };
  return Object.assign(store, { leads, outbox, acks, attempts });
}
