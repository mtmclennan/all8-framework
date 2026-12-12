import { afterEach, describe, expect, it, vi } from "vitest";

import { readConfig } from "../../src/lib/deploy/runtime";
import { LeadSubmissionSchema, normalizeLead } from "../../src/lib/forms/schema";
import { buildAdapters } from "../../worker/src/index";
import { memoryStore } from "../../worker/src/store";
import { baseEnv } from "./helpers";

const lead = (email: string) =>
  normalizeLead(LeadSubmissionSchema.parse({ submissionId: crypto.randomUUID(), formType: "contact", name: "QA", email, message: "Preview live email check.", consent: { contact: true } }), "test", new Date());

const ACK = JSON.stringify({ subject: "We received your request", paragraphs: ["Hi {{name}}, thanks."], signature: "Sample Trades", maxPerRecipientPerDay: 3 });
const previewEnv = (over = {}) =>
  baseEnv({ DEPLOYMENT_ENV: "preview", REQUIRED_DESTINATIONS: "email:internal,email:ack", ACK_TEMPLATE: ACK, HASH_SALT: "s", BREVO_API_KEY: "k", NOTIFY_EMAIL_FROM: "web@all8.test", NOTIFY_EMAIL_TO: "qa@all8.test", PREVIEW_LIVE_EMAIL: "true", TEST_RECIPIENTS: "qa@all8.test, QA2@all8.test", ...over });

describe("preview live email", () => {
  afterEach(() => vi.unstubAllGlobals());
  const brevo = () => {
    const calls: Array<{ to: string[] }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      calls.push({ to: (JSON.parse(String(init.body)).to as Array<{ email: string }>).map((t) => t.email) });
      return new Response(JSON.stringify({ messageId: "<m-1>" }), { status: 201 });
    }));
    return calls;
  };

  it("is off by default: preview simulates every destination", async () => {
    const calls = brevo();
    const env = previewEnv({ PREVIEW_LIVE_EMAIL: undefined });
    const a = buildAdapters(env, readConfig(env), memoryStore(), "https://p.example");
    expect(await a.get("email:ack")!.deliver(lead("qa@all8.test"), { idempotencyKey: crypto.randomUUID() })).toMatchObject({ note: "simulated" });
    expect(calls).toEqual([]);
  });

  it("sends only to authorized test recipients", async () => {
    const calls = brevo();
    const env = previewEnv();
    const a = buildAdapters(env, readConfig(env), memoryStore(), "https://p.example");
    const ctx = { idempotencyKey: crypto.randomUUID() };
    expect(await a.get("email:internal")!.deliver(lead("qa2@all8.test"), ctx)).toMatchObject({ ok: true, providerRef: "<m-1>" });
    expect(await a.get("email:ack")!.deliver(lead("qa2@all8.test"), ctx)).toMatchObject({ ok: true });
    expect(await a.get("email:ack")!.deliver(lead("someone@customer.example"), ctx)).toMatchObject({ ok: true, note: "withheld_unauthorized_recipient" });
    expect(calls.flatMap((c) => c.to)).toEqual(["qa@all8.test", "qa2@all8.test"]);
  });

  it("withholds internal notifications when NOTIFY_EMAIL_TO is not authorized, and reports it", async () => {
    const calls = brevo();
    const env = previewEnv({ NOTIFY_EMAIL_TO: "owner@realcustomer.example" });
    const cfg = readConfig(env);
    expect(cfg.problems.map((p) => p.code)).toContain("notify_not_authorized");
    const a = buildAdapters(env, cfg, memoryStore(), "https://p.example");
    expect(await a.get("email:internal")!.deliver(lead("qa@all8.test"), { idempotencyKey: crypto.randomUUID() })).toMatchObject({ note: "withheld_unauthorized_recipient" });
    expect(calls).toEqual([]);
  });

  it("needs recipients, and is a preview-only switch", () => {
    expect(readConfig(previewEnv({ TEST_RECIPIENTS: "" })).problems.map((p) => p.code)).toContain("test_recipients_missing");
    const prod = readConfig(previewEnv({ DEPLOYMENT_ENV: "production" }));
    expect(prod.problems.map((p) => p.code)).toContain("live_email_in_production");
    expect(prod.liveEmailRecipients).toBeUndefined();
  });
});
