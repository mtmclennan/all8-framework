/* eslint-disable prefer-const -- each fake adapter closes over the test harness that is created after it */
import { describe, expect, it } from "vitest";

import { LEASE_SECONDS, handleSubmission, processOutbox } from "../../worker/src/pipeline";
import type { LeadAdapter } from "../../worker/src/types";
import { body, setup } from "./helpers";

/**
 * Lease regressions. The clock is virtual: a "slow" provider advances it, so
 * a 100-second provider call costs no real time. Delivery is at-least-once;
 * these tests pin down when a duplicate can and cannot happen.
 */
describe("delivery leases", () => {
  const seconds = (s: ReturnType<typeof setup>, n: number) => s.advance(n / 60);
  const leads = async (s: ReturnType<typeof setup>, n: number) => {
    for (let i = 0; i < n; i++) await handleSubmission(body(), "ip", s.deps);
  };

  it("slow provider: rows queued behind slow deliveries are not delivered on an expired lease", async () => {
    // Old behaviour: 25 rows claimed at once with one 120 s lease; at 100 s per call, rows 3+ were sent after their lease expired.
    const calls: Array<{ id: string; leaseValid: boolean }> = [];
    let s!: ReturnType<typeof setup>;
    const slow: LeadAdapter = {
      name: "email:internal",
      deliver: async (l) => {
        const row = s.store.outbox.find((o) => o.lead_id === l.id)!;
        calls.push({ id: l.id, leaseValid: (row.lease ?? "") > s.deps.now().toISOString() });
        seconds(s, 100);
        return { ok: true };
      },
    };
    s = setup({ adapters: [slow], over: { defer: () => {} } });
    await leads(s, 5);
    const r = await processOutbox(s.deps, undefined, { budgetMs: 3_600_000 });
    expect(r).toMatchObject({ delivered: 5, leaseLost: 0 });
    expect(calls.every((c) => c.leaseValid)).toBe(true);
    // Only the row being delivered is ever held: nothing else sits in "delivering".
    expect(s.store.outbox.every((o) => o.status === "delivered")).toBe(true);
  });

  it("slow provider: the run budget stops new claims; remaining rows stay pending (not leased) for the next run", async () => {
    let s!: ReturnType<typeof setup>;
    const slow: LeadAdapter = { name: "email:internal", deliver: async () => (seconds(s, 15), { ok: true }) };
    s = setup({ adapters: [slow], over: { defer: () => {} } });
    await leads(s, 6);
    const r = await processOutbox(s.deps, undefined, { budgetMs: 20_000 });
    expect(r.delivered).toBe(2);
    expect(s.store.outbox.filter((o) => o.status === "pending")).toHaveLength(4);
    expect(s.store.outbox.some((o) => o.status === "delivering")).toBe(false);
  });

  it("concurrent processors started while another is mid-delivery take different rows; each row is sent once", async () => {
    const sent: string[] = [];
    let s!: ReturnType<typeof setup>;
    let nested = 0;
    const adapter: LeadAdapter = {
      name: "email:internal",
      deliver: async (l) => {
        sent.push(l.id);
        seconds(s, 10); // each call well inside the lease (calls are capped at DELIVERY_TIMEOUT_MS in real time)
        // A second runner (cron) starts while this delivery is in flight.
        if (nested++ === 0) await processOutbox(s.deps, undefined, { budgetMs: 3_600_000 });
        return { ok: true };
      },
    };
    s = setup({ adapters: [adapter], over: { defer: () => {} } });
    await leads(s, 4);
    await Promise.all([processOutbox(s.deps, undefined, { budgetMs: 3_600_000 }), processOutbox(s.deps, undefined, { budgetMs: 3_600_000 })]);
    expect(sent).toHaveLength(4);
    expect(new Set(sent).size).toBe(4);
    expect(s.store.outbox.every((o) => o.status === "delivered")).toBe(true);
  });

  it("expired lease: a row whose lease expired is not sent by its stale holder", async () => {
    const s = setup({ over: { defer: () => {} } });
    await leads(s, 1);
    const [row] = await s.deps.store.claimDue({ now: s.deps.now().toISOString(), leaseUntil: new Date(s.deps.now().getTime() + LEASE_SECONDS * 1000).toISOString(), token: "stale", limit: 1 });
    seconds(s, LEASE_SECONDS + 1);
    // The stale holder checks ownership before calling the provider: refused.
    expect(await s.deps.store.renew(row!.id, "stale", s.deps.now().toISOString(), "2099-01-01T00:00:00.000Z")).toBe(false);
    // A fresh runner reclaims and delivers.
    expect(await processOutbox(s.deps)).toMatchObject({ delivered: 1, leaseLost: 0 });
    expect(s.delivered).toHaveLength(1);
  });

  it("worker interruption: a runner killed mid-delivery leaves the row leased; after expiry it is redelivered with the SAME idempotency key", async () => {
    const keys: string[] = [];
    let s!: ReturnType<typeof setup>;
    let killed = false;
    const adapter: LeadAdapter = {
      name: "email:internal",
      deliver: async (_l, ctx) => {
        keys.push(ctx.idempotencyKey);
        if (!killed) {
          killed = true;
          return new Promise(() => {}); // the isolate is torn down: this call never returns and nothing is recorded
        }
        return { ok: true };
      },
    };
    s = setup({ adapters: [adapter], over: { defer: () => {} } });
    await leads(s, 1);
    void processOutbox(s.deps, undefined, { deliveryTimeoutMs: 60_000 });
    await new Promise((r) => setTimeout(r, 5));
    expect(s.store.outbox[0]?.status).toBe("delivering");
    expect(await processOutbox(s.deps)).toMatchObject({ delivered: 0 }); // lease still valid: nobody else touches it
    seconds(s, LEASE_SECONDS + 1);
    expect(await processOutbox(s.deps)).toMatchObject({ delivered: 1 });
    // At-least-once: the provider may have received both calls; the shared key lets Brevo deduplicate within 30 min.
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(s.store.outbox[0]?.attempts).toBe(2);
  });

  it("provider timeout: a hung call is cut off well inside the lease and retried later with the same key", async () => {
    const keys: string[] = [];
    let first = true;
    const hang: LeadAdapter = {
      name: "email:internal",
      deliver: async (_l, ctx) => {
        keys.push(ctx.idempotencyKey);
        if (first) {
          first = false;
          return new Promise(() => {});
        }
        return { ok: true, providerRef: "<m>" };
      },
    };
    const s = setup({ adapters: [hang], over: { defer: () => {} } });
    await leads(s, 1);
    const r = await processOutbox(s.deps, undefined, { deliveryTimeoutMs: 20 });
    expect(r).toMatchObject({ retried: 1, leaseLost: 0 });
    expect(s.store.outbox[0]).toMatchObject({ status: "pending", error: "timeout_unconfirmed" });
    s.advance(5);
    expect(await processOutbox(s.deps)).toMatchObject({ delivered: 1 });
    expect(keys[0]).toBe(keys[1]);
  });

  it("duplicate risk is bounded: a holder that overran its lease cannot record a result over the new holder's", async () => {
    const calls: string[] = [];
    let s!: ReturnType<typeof setup>;
    let overran = false;
    const adapter: LeadAdapter = {
      name: "email:internal",
      deliver: async (_l, ctx) => {
        calls.push(ctx.idempotencyKey);
        if (!overran) {
          overran = true;
          seconds(s, LEASE_SECONDS + 5); // first call overruns its lease (only possible if timeouts fail)
          await processOutbox(s.deps); // meanwhile cron reclaims and delivers
          return { ok: false, retryable: true, error: "HTTP 503" };
        }
        return { ok: true, providerRef: "<m-2>" };
      },
    };
    s = setup({ adapters: [adapter], over: { defer: () => {} } });
    await leads(s, 1);
    const r = await processOutbox(s.deps);
    expect(r).toMatchObject({ leaseLost: 1, retried: 0 });
    expect(s.store.outbox[0]).toMatchObject({ status: "delivered", providerRef: "<m-2>" });
    expect(calls).toHaveLength(2); // the documented at-least-once case
    expect(calls[0]).toBe(calls[1]);
  });
});
