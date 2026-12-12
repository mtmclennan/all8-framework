import { describe, expect, it } from "vitest";

import { ackAdapter, internalNotifyAdapter } from "../../worker/src/adapters/brevo";
import { webhookAdapter } from "../../worker/src/adapters/webhook";
import { hmacHex } from "../../worker/src/crypto";
import { memoryStore } from "../../worker/src/store";
import { signFileUrl, verifyFileSignature } from "../../worker/src/uploads";
import { LeadSubmissionSchema, normalizeLead } from "../../src/lib/forms/schema";

const lead = (over: Record<string, unknown> = {}) =>
  normalizeLead(LeadSubmissionSchema.parse({ submissionId: crypto.randomUUID(), formType: "quote", name: "Pat <script>", email: "pat@example.com", message: "Visit http://evil.example now <b>", consent: { contact: true }, ...over }), "sample", new Date(0));

function capture() {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response("{}"))) as unknown as typeof fetch;
  return { calls, f };
}

describe("webhook adapter", () => {
  it("signs the body and sends the idempotency key it was given", async () => {
    const { calls, f } = capture();
    const l = lead();
    expect(await webhookAdapter("https://hooks.example/x", "s3cret", {}, f).deliver(l, { idempotencyKey: `${l.id}:webhook` })).toEqual({ ok: true });
    const h = calls[0]!.init.headers as Record<string, string>;
    expect(h["x-all8-idempotency-key"]).toBe(`${l.id}:webhook`);
    expect(h["x-all8-signature"]).toBe(await hmacHex("s3cret", calls[0]!.init.body as string));
  });
  it("4xx is permanent, 5xx and 429 retry", async () => {
    const r = (status: number) => webhookAdapter("u", "s", {}, (async () => new Response("", { status })) as unknown as typeof fetch).deliver(lead(), { idempotencyKey: "k" });
    expect(await r(400)).toMatchObject({ ok: false, retryable: false });
    expect(await r(502)).toMatchObject({ ok: false, retryable: true });
    expect(await r(429)).toMatchObject({ ok: false, retryable: true });
  });
});

describe("internal notification", () => {
  it("escapes visitor content in HTML", async () => {
    const { calls, f } = capture();
    await internalNotifyAdapter({ apiKey: "k", to: "a@b.co", from: "w@b.co", businessName: "Sample Trades" }, f).deliver(lead(), { idempotencyKey: "k" });
    const payload = JSON.parse(calls[0]!.init.body as string);
    expect(payload.htmlContent).not.toContain("<script>");
    expect(payload.htmlContent).toContain("&lt;script&gt;");
    expect(payload.replyTo.email).toBe("pat@example.com");
  });
});

describe("Brevo send semantics", () => {
  const send = (res: Response | Error) =>
    internalNotifyAdapter({ apiKey: "k", to: "a@b.co", from: "w@b.co", businessName: "Biz" }, (async () => {
      if (res instanceof Error) throw res;
      return res;
    }) as unknown as typeof fetch);
  const key = "0d4f1c9e-8a6b-4f6e-9c2d-1b2a3c4d5e6f";
  it("sends the stored UUID as idempotencyKey (header and headers object) and records the messageId", async () => {
    const { calls, f } = capture();
    const ok = await internalNotifyAdapter({ apiKey: "k", to: "a@b.co", from: "w@b.co", businessName: "Biz" }, (async (u: string, i: RequestInit) => (calls.push({ url: u, init: i }), new Response(JSON.stringify({ messageId: "<abc@smtp-relay>" }), { status: 201 }))) as unknown as typeof fetch).deliver(lead(), { idempotencyKey: key });
    expect(ok).toEqual({ ok: true, providerRef: "<abc@smtp-relay>", note: "accepted" });
    expect((calls[0]!.init.headers as Record<string, string>).idempotencyKey).toBe(key);
    expect(JSON.parse(calls[0]!.init.body as string).headers.idempotencyKey).toBe(key);
    void f;
  });
  it("treats Brevo's duplicate_parameter answer as already accepted", async () => {
    expect(await send(new Response(JSON.stringify({ code: "duplicate_parameter", message: "duplicate" }), { status: 400 })).deliver(lead(), { idempotencyKey: key })).toEqual({ ok: true, note: "deduplicated_by_provider" });
  });
  it("authentication failures are permanent; rate limits, 5xx and timeouts retry", async () => {
    expect(await send(new Response("{}", { status: 401 })).deliver(lead(), { idempotencyKey: key })).toMatchObject({ ok: false, retryable: false, error: "auth_failed HTTP 401" });
    expect(await send(new Response("{}", { status: 429 })).deliver(lead(), { idempotencyKey: key })).toMatchObject({ ok: false, retryable: true });
    expect(await send(new Response("{}", { status: 503 })).deliver(lead(), { idempotencyKey: key })).toMatchObject({ ok: false, retryable: true });
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    expect(await send(timeout).deliver(lead(), { idempotencyKey: key })).toEqual({ ok: false, retryable: true, error: "timeout" });
  });
});

describe("customer acknowledgment", () => {
  const template = { subject: "We received your request", paragraphs: ["Hi {{name}}, thanks for contacting Sample Trades.", "We'll be in touch."], signature: "Sample Trades\n555-555-0100", maxPerRecipientPerDay: 1 };
  const make = (f: typeof fetch, store = memoryStore()) =>
    ackAdapter({ apiKey: "k", from: "web@sample.example", replyTo: "sales@sample.example", businessName: "Sample Trades", template, reserve: (l) => store.reserveAck(`h:${l.contact.email}`, l.id, new Date().toISOString(), 1) }, f);

  it("uses only approved wording plus the escaped name — never the visitor's message", async () => {
    const { calls, f } = capture();
    await make(f).deliver(lead(), { idempotencyKey: "k" });
    const p = JSON.parse(calls[0]!.init.body as string);
    expect(p.textContent).not.toContain("evil.example");
    expect(p.htmlContent).not.toContain("evil.example");
    expect(p.htmlContent).not.toContain("<script>");
    expect(p.textContent).toContain("Hi Pat script, thanks");
    expect(p.replyTo.email).toBe("sales@sample.example");
    expect(p.to).toEqual([{ email: "pat@example.com" }]);
  });

  it("throttles repeat acknowledgments to the same address but lets a retry of the same lead through", async () => {
    const { calls, f } = capture();
    const store = memoryStore();
    const a = make(f, store);
    const first = lead();
    await a.deliver(first, { idempotencyKey: "1" });
    await a.deliver(first, { idempotencyKey: "1" }); // retry of the same lead
    expect(await a.deliver(lead(), { idempotencyKey: "2" })).toEqual({ ok: true, note: "throttled" });
    expect(calls).toHaveLength(2);
  });

  it("skips leads without an email address", async () => {
    const { calls, f } = capture();
    expect(await make(f).deliver(lead({ email: "", phone: "5195550100" }), { idempotencyKey: "k" })).toEqual({ ok: true, note: "skipped_no_email" });
    expect(calls).toHaveLength(0);
  });
});

describe("uploads", () => {
  it("signed file links verify, expire and resist tampering", async () => {
    const sid = crypto.randomUUID();
    const uid = crypto.randomUUID();
    const now = Date.now();
    const url = new URL(await signFileUrl("https://x", "secret", sid, uid, now + 1000));
    const exp = url.searchParams.get("exp");
    const sig = url.searchParams.get("sig");
    expect(await verifyFileSignature("secret", sid, uid, exp, sig, now)).toBe(true);
    expect(await verifyFileSignature("secret", sid, uid, exp, sig, now + 2000)).toBe(false);
    expect(await verifyFileSignature("secret", sid, crypto.randomUUID(), exp, sig, now)).toBe(false);
    expect(await verifyFileSignature("other", sid, uid, exp, sig, now)).toBe(false);
  });
});
