import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";

import { LeadSubmissionSchema, normalizeLead } from "../../src/lib/forms/schema";
import { flattenLead, Q, toCsv } from "../../src/lib/ops/queries";
import { d1Store } from "../../worker/src/store";

/**
 * Runs the real SQL (ON CONFLICT, UPDATE … RETURNING, leases) against Miniflare's
 * local D1 (SQLite), using a throwaway persistence directory.
 */
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let dir: string;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "d1-"));
  proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: path.join(__dirname, "wrangler.test.json"), persist: { path: dir } });
  for (const f of fs.readdirSync("worker/migrations").sort()) {
    const sql = fs.readFileSync(path.join("worker/migrations", f), "utf8").replace(/--.*$/gm, "");
    for (const stmt of sql.split(";").map((s) => s.trim()).filter(Boolean)) await proxy.env.DB.prepare(stmt).run();
  }
}, 60_000);
afterAll(async () => {
  await proxy?.dispose();
  fs.rmSync(dir, { recursive: true, force: true });
});

const lead = (id = crypto.randomUUID(), message = "Closing a plant in March; need decommissioning.") =>
  normalizeLead(LeadSubmissionSchema.parse({ submissionId: id, formType: "quote", name: "Pat", email: "p@example.com", message, consent: { contact: true } }), "test", new Date("2026-12-12T12:00:00Z"));

describe("d1Store on real D1", () => {
  it("inserts once, recognises duplicates and conflicts", async () => {
    const s = d1Store(proxy.env.DB);
    const l = lead();
    expect(await s.insertLead(l, "h1", ["email:internal", "webhook"], { purgeAfter: "2027-12-12T00:00:00Z" })).toBe("inserted");
    expect(await s.insertLead(l, "h1", ["email:internal", "webhook"], { purgeAfter: "2027-12-12T00:00:00Z" })).toBe("duplicate");
    expect(await s.insertLead(lead(l.id, "Different text entirely here."), "h2", ["email:internal"], { purgeAfter: "x" })).toBe("conflict");
    const rows = await proxy.env.DB.prepare("SELECT COUNT(*) AS n FROM outbox WHERE lead_id = ?").bind(l.id).first<{ n: number }>();
    expect(rows?.n).toBe(2);
  });

  it("claims atomically: concurrent claims never share a row", async () => {
    const s = d1Store(proxy.env.DB);
    for (let i = 0; i < 12; i++) await s.insertLead(lead(), `h${i}`, ["email:internal"], { purgeAfter: "2027-12-12T00:00:00Z" });
    const now = "2026-12-12T12:00:00.000Z";
    const claims = await Promise.all(["a", "b", "c", "d"].map((token) => s.claimDue({ now, leaseUntil: "2026-12-12T12:02:00.000Z", token, limit: 50 })));
    const ids = claims.flat().map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(claims.flat().every((r) => r.payload !== "null")).toBe(true);
    // Leased rows are not claimable until the lease expires.
    expect(await s.claimDue({ now: "2026-12-12T12:01:00.000Z", leaseUntil: "2026-12-12T12:03:00.000Z", token: "e", limit: 50 })).toHaveLength(0);
    const after = await s.claimDue({ now: "2026-12-12T12:05:00.000Z", leaseUntil: "2026-12-12T12:07:00.000Z", token: "f", limit: 100 });
    expect(after.length).toBe(ids.length);
    // The original claimant lost its lease and cannot record a result.
    const victim = claims.flat()[0]!;
    expect(await s.complete(victim.id, victim.claim_token, "2026-12-12T12:06:00.000Z")).toBe(false);
    expect(await s.complete(victim.id, "f", "2026-12-12T12:06:00.000Z")).toBe(true);
  });

  it("throttles acknowledgments per recipient, retry-safe per lead", async () => {
    const s = d1Store(proxy.env.DB);
    const now = "2026-12-12T12:00:00.000Z";
    expect(await s.reserveAck("r1", "lead-1", now, 1)).toBe(true);
    expect(await s.reserveAck("r1", "lead-1", now, 1)).toBe(true);
    expect(await s.reserveAck("r1", "lead-2", now, 1)).toBe(false);
    expect(await s.reserveAck("r1", "lead-3", "2026-12-13T12:00:01.000Z", 1)).toBe(true);
  });

  it("keeps the same idempotency key across retries and records every attempt", async () => {
    const s = d1Store(proxy.env.DB);
    const l = lead();
    await s.insertLead(l, "hk", ["email:internal"], { purgeAfter: "2027-12-12T00:00:00Z" });
    const [first] = await s.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "t1", limit: 1, leadId: l.id });
    expect(first!.idempotency_key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await s.retryLater(first!.id, "t1", "2026-12-12T12:03:00.000Z", "HTTP 503", "2026-12-12T12:00:30.000Z")).toBe(true);
    const [second] = await s.claimDue({ now: "2026-12-12T12:03:00.000Z", leaseUntil: "2026-12-12T12:05:00.000Z", token: "t2", limit: 1, leadId: l.id });
    expect(second!.idempotency_key).toBe(first!.idempotency_key);
    expect(await s.complete(second!.id, "t2", "2026-12-12T12:03:05.000Z", "<msg-1>", "accepted")).toBe(true);
    const attempts = (await proxy.env.DB.prepare(Q.showAttempts(l.id)).all()).results;
    expect(attempts.map((a) => [a.attempt, a.outcome, a.error, a.provider_ref])).toEqual([[1, "retry", "HTTP 503", null], [2, "delivered", null, "<msg-1>"]]);
  });

  it("ops queries: status, failed, replay (new key, attempts reset) and export", async () => {
    const s = d1Store(proxy.env.DB);
    const l = lead();
    await s.insertLead(l, "hr", ["webhook"], { purgeAfter: "2027-12-12T00:00:00Z" });
    const [row] = await s.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "x", limit: 1, leadId: l.id });
    await s.fail(row!.id, "x", "HTTP 400", "2026-12-12T12:00:01.000Z");
    const failed = (await proxy.env.DB.prepare(Q.failed(50)).all()).results;
    expect(failed.some((f) => f.lead_id === l.id && f.last_error === "HTTP 400")).toBe(true);
    for (const sql of Q.replay({ leadId: l.id })) await proxy.env.DB.prepare(sql).run();
    const after = (await proxy.env.DB.prepare(Q.showOutbox(l.id)).all()).results[0]!;
    expect(after).toMatchObject({ status: "pending", attempts: 0 });
    expect(after.idempotency_key).not.toBe(row!.idempotency_key);
    expect((await proxy.env.DB.prepare(Q.showAttempts(l.id)).all()).results.map((a) => a.outcome)).toEqual(["failed", "manual_replay"]);
    const status = (await proxy.env.DB.prepare(Q.status).all()).results;
    expect(status.length).toBeGreaterThan(0);
    const exp = (await proxy.env.DB.prepare(Q.exportLeads("2026-01-01")).all<{ id: string; received_at: string; form_type: string; payload: string }>()).results.map(flattenLead);
    expect(exp.find((e) => e.id === l.id)).toMatchObject({ name: "Pat", email: "p@example.com" });
    expect(() => Q.show("1' OR '1'='1")).toThrow();
  });

  it("replay leaves delivered rows alone unless --resend names one lead and destination, and reports the count", async () => {
    const s = d1Store(proxy.env.DB);
    const l = lead();
    await s.insertLead(l, "hd", ["email:internal"], { purgeAfter: "2027-12-12T00:00:00Z" });
    const [row] = await s.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "y", limit: 1, leadId: l.id });
    await s.complete(row!.id, "y", "2026-12-12T12:00:01.000Z", "<msg-9>", "accepted");
    const run = async (sql: string[]) => (await proxy.env.DB.batch(sql.map((q) => proxy.env.DB.prepare(q)))).at(-1)!.results[0] as { requeued: number };
    expect(await run(Q.replay({ leadId: l.id }))).toEqual({ requeued: 0 });
    expect(() => Q.replay({ leadId: l.id, resend: true })).toThrow(/destination/);
    expect(() => Q.replay({ allFailed: true, destination: "email:internal", resend: true })).toThrow();
    expect(await run(Q.replay({ leadId: l.id, destination: "email:internal", resend: true }))).toEqual({ requeued: 1 });
    expect((await proxy.env.DB.prepare(Q.showOutbox(l.id)).all()).results[0]).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("renew: only the current holder with an unexpired lease may start a delivery (real SQL)", async () => {
    const s = d1Store(proxy.env.DB);
    const l = lead();
    await s.insertLead(l, "hr", ["email:internal"], { purgeAfter: "2027-12-12T00:00:00Z" });
    const [row] = await s.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "a", limit: 1, leadId: l.id });
    expect(await s.renew(row!.id, "wrong", "2026-12-12T12:00:30.000Z", "2026-12-12T12:02:30.000Z")).toBe(false);
    expect(await s.renew(row!.id, "a", "2026-12-12T12:00:30.000Z", "2026-12-12T12:02:30.000Z")).toBe(true);
    expect(await s.renew(row!.id, "a", "2026-12-12T12:02:31.000Z", "2026-12-12T12:04:31.000Z")).toBe(false); // expired
    const [again] = await s.claimDue({ now: "2026-12-12T12:02:31.000Z", leaseUntil: "2026-12-12T12:04:31.000Z", token: "b", limit: 1, leadId: l.id });
    expect(again?.idempotency_key).toBe(row!.idempotency_key);
    expect(await s.complete(row!.id, "a", "2026-12-12T12:02:40.000Z")).toBe(false);
    expect(await s.complete(again!.id, "b", "2026-12-12T12:02:40.000Z", "<m>")).toBe(true);
  });

  it("erase removes one lead with its outbox, attempts and ack reservation, and nothing else", async () => {
    const s = d1Store(proxy.env.DB);
    const keep = lead();
    const gone = lead();
    for (const l of [keep, gone]) await s.insertLead(l, "he", ["email:internal"], { purgeAfter: "2027-12-12T00:00:00Z" });
    const [row] = await s.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "e", limit: 1, leadId: gone.id });
    await s.complete(row!.id, "e", "2026-12-12T12:00:01.000Z", "<m>");
    await s.reserveAck("hash", gone.id, "2026-12-12T12:00:00.000Z", 3);
    const res = await proxy.env.DB.batch(Q.erase(gone.id).map((q) => proxy.env.DB.prepare(q)));
    expect(res.at(-1)!.results[0]).toEqual({ erased: 1 });
    for (const [t, col] of [["leads", "id"], ["outbox", "lead_id"], ["outbox_attempts", "lead_id"], ["ack_log", "lead_id"]] as const) {
      expect(await proxy.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} = ?`).bind(gone.id).first<{ n: number }>()).toEqual({ n: 0 });
    }
    expect(await proxy.env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE id = ?").bind(keep.id).first<{ n: number }>()).toEqual({ n: 1 });
    expect(() => Q.erase("1' OR '1'='1")).toThrow();
  });

  it("CSV export neutralises spreadsheet formulas", () => {
    expect(toCsv([{ name: "=HYPERLINK(\"x\")", note: "a,b" }])).toBe('name,note\n"\'=HYPERLINK(""x"")","a,b"\n');
  });

  it("purges leads past retention with their outbox rows", async () => {
    const s = d1Store(proxy.env.DB);
    const l = lead();
    await s.insertLead(l, "hp", ["email:internal"], { purgeAfter: "2026-01-01T00:00:00Z" });
    const [row] = await s.claimDue({ now: "2026-12-12T12:00:00.000Z", leaseUntil: "2026-12-12T12:02:00.000Z", token: "p", limit: 1, leadId: l.id });
    await s.retryLater(row!.id, "p", "2026-12-12T13:00:00.000Z", "HTTP 503 for owner@example.com", "2026-12-12T12:00:01.000Z");
    expect(await proxy.env.DB.prepare("SELECT COUNT(*) AS n FROM outbox_attempts WHERE lead_id = ?").bind(l.id).first<{ n: number }>()).toEqual({ n: 1 });
    expect(await s.purgeExpired("2026-12-12T00:00:00Z")).toBeGreaterThanOrEqual(1);
    expect(await proxy.env.DB.prepare("SELECT COUNT(*) AS n FROM outbox_attempts WHERE lead_id = ?").bind(l.id).first<{ n: number }>()).toEqual({ n: 0 });
    expect(await proxy.env.DB.prepare("SELECT COUNT(*) AS n FROM outbox WHERE lead_id = ?").bind(l.id).first<{ n: number }>()).toEqual({ n: 0 });
  });
});
