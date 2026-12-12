import { describe, expect, it, vi } from "vitest";

import { isTurnstileTestKey, readConfig } from "../../src/lib/deploy/runtime";
import { preflightDeploy } from "../../src/lib/deploy/config";
import { turnstileVerifier } from "../../worker/src/turnstile";
import { scaffoldSite } from "../helpers/scaffold";
import fs from "node:fs";
import path from "node:path";

// Cloudflare's documented test credentials (public, safe to commit).
const PASS_SECRET = "1x0000000000000000000000000000000AA";
const FAIL_SECRET = "2x0000000000000000000000000000000AA";
const PASS_SITEKEY = "1x00000000000000000000AA";

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("Turnstile", () => {
  it("recognises Cloudflare's test keys", () => {
    for (const k of [PASS_SECRET, FAIL_SECRET, "3x0000000000000000000000000000000AA", PASS_SITEKEY, "2x00000000000000000000AB", "1x00000000000000000000BB", "3x00000000000000000000FF"]) expect(isTurnstileTestKey(k)).toBe(true);
    expect(isTurnstileTestKey("0xNOT_A_TEST_KEY_EXAMPLE")).toBe(false);
    expect(isTurnstileTestKey(undefined)).toBe(false);
  });

  it("production never verifies with a test secret (fails closed) and reports it", () => {
    expect(turnstileVerifier({ secret: PASS_SECRET, production: true, allowedHosts: ["www.x.ca"] })).toBeUndefined();
    const cfg = readConfig({ SITE_ID: "s", DEPLOYMENT_ENV: "production", ALLOWED_ORIGINS: "www.x.ca", REQUIRED_DESTINATIONS: "webhook", TURNSTILE_SECRET: PASS_SECRET });
    expect(cfg.problems.map((p) => p.code)).toContain("turnstile_test_key");
  });

  it("preview/dev may use test secrets for automated tests", async () => {
    const v = turnstileVerifier({ secret: PASS_SECRET, production: false, allowedHosts: ["localhost:8787"], fetcher: reply({ success: true, hostname: "example.com" }) })!;
    expect(await v("XXXX.DUMMY.TOKEN.XXXX", "1.2.3.4")).toBe(true);
    const f = turnstileVerifier({ secret: FAIL_SECRET, production: false, allowedHosts: [], fetcher: reply({ success: false, "error-codes": ["invalid-input-response"] }) })!;
    expect(await f("XXXX.DUMMY.TOKEN.XXXX", "1.2.3.4")).toBe(false);
  });

  it("production checks the token was issued for this site's hostname", async () => {
    const ok = turnstileVerifier({ secret: "real-secret", production: true, allowedHosts: ["www.x.ca", "x.ca"], fetcher: reply({ success: true, hostname: "www.x.ca" }) })!;
    expect(await ok("t", "ip")).toBe(true);
    const other = turnstileVerifier({ secret: "real-secret", production: true, allowedHosts: ["www.x.ca"], fetcher: reply({ success: true, hostname: "evil.example" }) })!;
    expect(await other("t", "ip")).toBe(false);
  });

  it("missing tokens fail without a network call; siteverify outages throw (pipeline answers 503)", async () => {
    const f = reply({ success: true });
    const v = turnstileVerifier({ secret: "s", production: false, allowedHosts: [], fetcher: f })!;
    expect(await v(undefined, "ip")).toBe(false);
    expect(f).not.toHaveBeenCalled();
    const down = turnstileVerifier({ secret: "s", production: false, allowedHosts: [], fetcher: reply({}, 500) })!;
    await expect(down("t", "ip")).rejects.toThrow(/500/);
  });

  it("preflight refuses a test site key for production", () => {
    const dir = scaffoldSite();
    const f = path.join(dir, "deploy.json");
    const d = JSON.parse(fs.readFileSync(f, "utf8"));
    d.production.turnstileSiteKey = PASS_SITEKEY;
    fs.writeFileSync(f, JSON.stringify(d));
    expect(preflightDeploy(dir, "production").map((x) => x.message).some((m) => m.includes("test key"))).toBe(true);
  });
});
