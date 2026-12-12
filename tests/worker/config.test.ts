import { describe, expect, it } from "vitest";

import { logAdapter } from "../../worker/src/adapters/log";
import { readConfig } from "../../src/lib/deploy/runtime";
import { buildAdapters } from "../../worker/src/index";
import { memoryStore } from "../../worker/src/store";
import { baseEnv, productionEnv } from "./helpers";

const codes = (env: Parameters<typeof readConfig>[0]) => readConfig(env).problems.map((p) => p.code);

describe("worker configuration", () => {
  it("a complete production config has no problems", () => {
    expect(codes(productionEnv())).toEqual([]);
  });
  it("reports each missing production secret", () => {
    const c = codes(productionEnv({ TURNSTILE_SECRET: undefined, HASH_SALT: undefined, ALERT_WEBHOOK_URL: undefined, BREVO_API_KEY: undefined, NOTIFY_EMAIL_TO: undefined, LEAD_RATE_LIMITER: undefined }));
    expect(c).toEqual(expect.arrayContaining(["turnstile_missing", "hash_salt_missing", "alerts_missing", "email_key_missing", "email_to_missing", "rate_limiter_missing"]));
  });
  it("requires a destination that notifies the business", () => {
    expect(codes(baseEnv({ REQUIRED_DESTINATIONS: "email:ack", ACK_TEMPLATE: JSON.stringify({ subject: "Thanks!", paragraphs: ["Hi"], signature: "Us" }) }))).toContain("no_business_destination");
    expect(codes(baseEnv({ REQUIRED_DESTINATIONS: "" }))).toContain("no_business_destination");
  });
  it("rejects unknown destinations, bad ack templates and empty origins", () => {
    expect(codes(baseEnv({ REQUIRED_DESTINATIONS: "email:internal,fax" }))).toContain("destination_unknown");
    expect(codes(baseEnv({ REQUIRED_DESTINATIONS: "email:internal,email:ack", ACK_TEMPLATE: "{" }))).toContain("ack_template_invalid");
    expect(codes(baseEnv({ ALLOWED_ORIGINS: "" }))).toContain("origins_missing");
  });
  it("webhook destination requires URL and secret in production", () => {
    expect(codes(productionEnv({ REQUIRED_DESTINATIONS: "email:internal,webhook" }))).toContain("webhook_missing");
  });
  it("the log adapter cannot be constructed in production", () => {
    expect(() => logAdapter("email:internal", "production")).toThrow();
  });
  it("production builds no adapter for an unconfigured destination (no silent fallback)", () => {
    const env = productionEnv({ BREVO_API_KEY: undefined });
    const adapters = buildAdapters(env, readConfig(env), memoryStore(), "https://www.example.com");
    expect(adapters.has("email:internal")).toBe(false);
  });
  it("preview simulates every destination, even with real credentials present", async () => {
    const env = productionEnv({ DEPLOYMENT_ENV: "preview" });
    const adapters = buildAdapters(env, readConfig(env), memoryStore(), "https://x");
    const r = await adapters.get("email:internal")!.deliver({ id: "x", formType: "contact" } as never, { idempotencyKey: "k" });
    expect(r).toEqual({ ok: true, note: "simulated" });
  });
});
