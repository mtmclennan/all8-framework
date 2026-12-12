import { describe, expect, it } from "vitest";

import { handleSubmission, MAX_ATTEMPTS, processOutbox } from "../../worker/src/pipeline";
import type { LeadAdapter } from "../../worker/src/types";
import { baseEnv, body, productionEnv, setup } from "./helpers";

describe("lead intake", () => {
  it("stores the lead before acknowledging, then delivers in the background", async () => {
    const s = setup();
    const r = await handleSubmission(body(), "1.2.3.4", s.deps);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, captured: true, duplicate: false });
    expect(s.store.leads.size).toBe(1);
    await s.flush();
    expect(s.delivered).toHaveLength(1);
    expect(s.store.outbox[0]?.status).toBe("delivered");
  });

  it("silently drops honeypot submissions", async () => {
    const s = setup();
    expect((await handleSubmission(body({ company_website: "x" }), "ip", s.deps)).body).toEqual({ ok: true, captured: false });
    expect(s.store.leads.size).toBe(0);
  });

  it("returns field errors for invalid input", async () => {
    const r = await handleSubmission(body({ email: "", phone: "" }), "ip", setup().deps);
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors).toHaveProperty("email");
  });

  it("treats an identical resubmission as a duplicate (no second delivery)", async () => {
    const s = setup();
    const b = body();
    await handleSubmission(b, "ip", s.deps);
    const again = await handleSubmission(JSON.stringify({ ...JSON.parse(b), turnstileToken: "different-token" }), "ip", s.deps);
    expect(again.body).toMatchObject({ captured: true, duplicate: true });
    expect(s.store.outbox).toHaveLength(1);
    expect(s.deferred).toHaveLength(1);
  });

  it("rejects the same submission id with different content (409), keeping the original", async () => {
    const s = setup();
    const id = crypto.randomUUID();
    await handleSubmission(body({ submissionId: id }), "ip", s.deps);
    const r = await handleSubmission(body({ submissionId: id, message: "A completely different request text." }), "ip", s.deps);
    expect(r.status).toBe(409);
    expect(s.store.leads.get(id)?.lead.request.message).toBe("Please call me about a decommissioning job.");
  });

  it("does not report capture when storage fails, and alerts", async () => {
    const s = setup();
    s.deps.store.insertLead = async () => {
      throw new Error("D1 down");
    };
    const r = await handleSubmission(body(), "ip", s.deps);
    expect(r.status).toBe(500);
    expect(r.body.captured).toBeUndefined();
    expect(s.alert).toHaveBeenCalled();
  });

  it("fails closed in production without Turnstile", async () => {
    const s = setup({ env: productionEnv({ TURNSTILE_SECRET: undefined }) });
    expect((await handleSubmission(body(), "ip", s.deps)).status).toBe(503);
    expect(s.store.leads.size).toBe(0);
  });

  it("rejects failed Turnstile and rate-limited requests", async () => {
    expect((await handleSubmission(body(), "ip", setup({ over: { verifyTurnstile: async () => false } }).deps)).status).toBe(403);
    expect((await handleSubmission(body(), "ip", setup({ over: { rateLimit: async () => false } }).deps)).status).toBe(429);
  });

  it("enforces configured form fields server-side", async () => {
    const s = setup({ over: { validateFields: (l): Record<string, string> => (l.contact.phone ? {} : { phone: "This field is required" }) } });
    const r = await handleSubmission(body(), "ip", s.deps);
    expect(r.status).toBe(400);
    expect(r.body.fieldErrors).toEqual({ phone: "This field is required" });
  });

  it("rejects upload ids when uploads are disabled or ids are foreign", async () => {
    const up = crypto.randomUUID();
    expect((await handleSubmission(body({ uploads: [up] }), "ip", setup().deps)).status).toBe(400);
    const s = setup({ env: baseEnv({ UPLOAD_MODE: "images", UPLOADS: {} as R2Bucket, HASH_SALT: "s" }), over: { verifyUploads: async (_sid, ids) => ids } });
    expect((await handleSubmission(body({ uploads: [up] }), "ip", s.deps)).status).toBe(400);
    expect(s.store.leads.size).toBe(0);
  });

  it("rejects oversized bodies", async () => {
    expect((await handleSubmission(body({ message: "x".repeat(40_000) }), "ip", setup().deps)).status).toBe(413);
  });
});

describe("production configuration failures", () => {
  it("keeps the lead and leaves delivery pending when email credentials are missing — never simulated", async () => {
    const env = productionEnv({ BREVO_API_KEY: undefined, TURNSTILE_SECRET: "t" });
    const s = setup({ env, adapters: [], over: { verifyTurnstile: async () => true } });
    const r = await handleSubmission(body(), "ip", s.deps);
    expect(r.status).toBe(200);
    await s.flush();
    const row = s.store.outbox[0]!;
    expect(row.status).toBe("pending");
    expect(row.error).toBe("not_configured");
    expect(s.alert).toHaveBeenCalledWith(expect.stringContaining("email_key_missing"));
  });

  it("delivers the pending lead once the credential is fixed", async () => {
    const env = productionEnv({ BREVO_API_KEY: undefined });
    const s = setup({ env, adapters: [], over: { verifyTurnstile: async () => true } });
    await handleSubmission(body(), "ip", s.deps);
    await s.flush();
    const sent: string[] = [];
    s.deps.adapters.set("email:internal", { name: "email:internal", deliver: async (l) => (sent.push(l.id), { ok: true }) });
    s.advance(10);
    await processOutbox(s.deps);
    expect(sent).toHaveLength(1);
    expect(s.store.outbox[0]?.status).toBe("delivered");
  });
});

describe("outbox delivery", () => {
  const slow = (name: string, calls: string[], ms = 20): LeadAdapter => ({
    name,
    deliver: async (l) => {
      calls.push(l.id);
      await new Promise((r) => setTimeout(r, ms));
      return { ok: true };
    },
  });

  it("concurrent runners deliver each row exactly once", async () => {
    const calls: string[] = [];
    const s = setup({ adapters: [slow("email:internal", calls)], over: { defer: () => {} } });
    for (let i = 0; i < 10; i++) await handleSubmission(body(), "ip", s.deps);
    const results = await Promise.all([processOutbox(s.deps), processOutbox(s.deps), processOutbox(s.deps)]);
    expect(calls).toHaveLength(10);
    expect(new Set(calls).size).toBe(10);
    expect(results.reduce((n, r) => n + r.delivered, 0)).toBe(10);
    expect(s.store.outbox.every((o) => o.status === "delivered")).toBe(true);
  });

  it("reclaims a row whose runner died after its lease expired; the stale runner cannot overwrite the result", async () => {
    const s = setup({ over: { defer: () => {} } });
    await handleSubmission(body(), "ip", s.deps);
    const stale = await s.deps.store.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "dead-runner", limit: 10 });
    expect(stale).toHaveLength(1);
    expect(await s.deps.store.claimDue({ now: "2026-12-12T12:01:00.000Z", leaseUntil: "2026-12-12T12:03:00.000Z", token: "early", limit: 10 })).toHaveLength(0);
    s.advance(5);
    const r = await processOutbox(s.deps);
    expect(r.delivered).toBe(1);
    expect(await s.deps.store.fail(stale[0]!.id, "dead-runner", "late result")).toBe(false);
    expect(s.store.outbox[0]?.status).toBe("delivered");
  });

  it("retries with backoff, then marks failed and alerts — the lead is kept", async () => {
    const flaky: LeadAdapter = { name: "email:internal", deliver: async () => ({ ok: false, retryable: true, error: "HTTP 503" }) };
    const s = setup({ adapters: [flaky] });
    await handleSubmission(body(), "ip", s.deps);
    await s.flush();
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      s.advance(400);
      await processOutbox(s.deps);
    }
    expect(s.store.outbox[0]?.status).toBe("failed");
    expect(s.store.outbox[0]?.attempts).toBe(MAX_ATTEMPTS);
    expect(s.store.leads.size).toBe(1);
    expect(s.alert).toHaveBeenCalledWith(expect.stringContaining("FAILED"));
  });

  it("treats a thrown adapter error as retryable", async () => {
    const boom: LeadAdapter = { name: "email:internal", deliver: async () => { throw new Error("boom"); } };
    const s = setup({ adapters: [boom] });
    await handleSubmission(body(), "ip", s.deps);
    await s.flush();
    expect(s.store.outbox[0]).toMatchObject({ status: "pending", error: "boom" });
    expect(s.store.attempts).toEqual([{ outboxId: 1, attempt: 1, outcome: "retry", error: "boom" }]);
  });

  it("passes the same stored UUID idempotency key on every retry of a row", async () => {
    const keys: string[] = [];
    const s = setup({ adapters: [{ name: "email:internal", deliver: async (_l, c) => (keys.push(c.idempotencyKey), { ok: false, retryable: true, error: "x" }) }] });
    await handleSubmission(body(), "ip", s.deps);
    await s.flush();
    s.advance(10);
    await processOutbox(s.deps);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
