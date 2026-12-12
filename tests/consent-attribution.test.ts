import { describe, expect, it } from "vitest";

import { CONSENT_KEY, consentPrepaintScript, googleSignals, readConsent, writeConsent, type ConsentPolicy } from "../src/lib/analytics/consent";
import { ATTR_KEY, AttributionStore, type AttributionEnv } from "../src/lib/attribution/capture";
import { LeadSubmissionSchema, normalizeLead } from "../src/lib/forms/schema";

class Mem implements Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const optIn: ConsentPolicy = { mode: "opt-in", maxAgeDays: 365, respectGpc: true };
const notice: ConsentPolicy = { mode: "notice", maxAgeDays: 365, respectGpc: true };
const now = new Date("2026-12-12T12:00:00Z");
const ALL = { analytics: "granted", ads: "granted", attribution: "granted" } as const;
const NONE = { analytics: "denied", ads: "denied", attribution: "denied" } as const;

describe("consent categories", () => {
  it("first visit: opt-in denies everything non-essential; notice allows analytics only", () => {
    expect(readConsent(new Mem(), optIn, now)).toMatchObject({ ...NONE, decided: false });
    expect(readConsent(new Mem(), notice, now)).toMatchObject({ analytics: "granted", ads: "denied", attribution: "denied", decided: false });
  });
  it("accept all / reject all / individual categories persist", () => {
    const s = new Mem();
    writeConsent(s, ALL, optIn, now);
    expect(readConsent(s, optIn, now)).toMatchObject({ ...ALL, decided: true });
    writeConsent(s, NONE, optIn, now);
    expect(readConsent(s, optIn, now)).toMatchObject({ ...NONE, decided: true });
    writeConsent(s, { analytics: "granted", ads: "denied", attribution: "granted" }, optIn, now);
    expect(readConsent(s, optIn, now)).toMatchObject({ analytics: "granted", ads: "denied", attribution: "granted" });
  });
  it("expiry is configurable", () => {
    const s = new Mem();
    writeConsent(s, ALL, { ...optIn, maxAgeDays: 30 }, now);
    expect(readConsent(s, { ...optIn, maxAgeDays: 30 }, new Date("2027-01-10T12:00:00Z")).decided).toBe(true);
    expect(readConsent(s, { ...optIn, maxAgeDays: 30 }, new Date("2027-01-12T12:00:01Z")).decided).toBe(false);
    expect(s.getItem(CONSENT_KEY)).toBeNull();
  });
  it("ignores older-version and malformed records", () => {
    const s = new Mem();
    s.setItem(CONSENT_KEY, JSON.stringify({ v: 2, analytics: "granted", ads: "granted", decidedAt: now.toISOString() }));
    expect(readConsent(s, optIn, now).decided).toBe(false);
    s.setItem(CONSENT_KEY, "{bad");
    expect(readConsent(s, optIn, now).decided).toBe(false);
  });
  it("GPC denies advertising and attribution even after 'accept all'", () => {
    const s = new Mem();
    expect(writeConsent(s, ALL, optIn, now, true)).toMatchObject({ analytics: "granted", ads: "denied", attribution: "denied" });
    writeConsent(s, ALL, optIn, now, false);
    expect(readConsent(s, optIn, now, true)).toMatchObject({ ads: "denied", attribution: "denied" });
    expect(readConsent(s, { ...optIn, respectGpc: false }, now, true).ads).toBe("granted");
  });
  it("maps to Google Consent Mode signals", () => {
    expect(googleSignals({ analytics: "granted", ads: "denied", attribution: "granted" })).toEqual({ analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  });
});

describe("attribution under consent", () => {
  const env = (persistent = new Mem(), session = new Mem()): AttributionEnv & { persistent: Mem; session: Mem } => ({ persistent, session, now, randomId: () => "anon-12345678" });
  const ad = "https://www.x.com/lp/a?utm_source=google&utm_medium=cpc&utm_campaign=rig&gclid=abc";

  it("without attribution consent: stores nothing and drops click IDs", () => {
    const e = env();
    const s = new AttributionStore(30);
    s.capture(e, ad, "https://news.example/story?x=1", false);
    expect(e.persistent.m.size + e.session.m.size).toBe(0);
    const a = s.current(e);
    expect(a.consented).toBe(false);
    expect(a.anonymousId).toBeUndefined();
    expect(a.firstTouch).toBeUndefined();
    expect(a.lastTouch).toMatchObject({ source: "google", medium: "cpc", campaign: "rig" });
    expect(a.lastTouch?.gclid).toBeUndefined();
  });

  it("with consent: persists first and last touch; internal navigation keeps them", () => {
    const e = env();
    const s = new AttributionStore(30);
    s.capture(e, ad, "", true);
    s.capture({ ...e, now: new Date("2026-12-13T12:00:00Z") }, "https://www.x.com/about", "https://www.x.com/", true);
    s.capture({ ...e, now: new Date("2026-12-14T12:00:00Z") }, "https://www.x.com/", "https://www.linkedin.com/feed/", true);
    const a = s.current({ ...e, now: new Date("2026-12-14T12:00:00Z") });
    expect(a.firstTouch).toMatchObject({ source: "google", gclid: "abc" });
    expect(a.lastTouch).toMatchObject({ source: "www.linkedin.com", medium: "referral" });
    expect(a.consented).toBe(true);
  });

  it("drops touches older than the retention period", () => {
    const e = env();
    new AttributionStore(30).capture(e, ad, "", true);
    const later = new AttributionStore(30);
    later.capture({ ...e, now: new Date("2027-01-20T12:00:00Z") }, "https://www.x.com/", "", true);
    expect(later.current({ ...e, now: new Date("2027-01-20T12:00:00Z") }).firstTouch).toBeUndefined();
  });

  it("withdrawal deletes stored data and identifiers", () => {
    const e = env();
    const s = new AttributionStore(30);
    s.capture(e, ad, "", true);
    expect(e.persistent.getItem(ATTR_KEY)).not.toBeNull();
    s.withdraw(e);
    expect(e.persistent.getItem(ATTR_KEY)).toBeNull();
    const a = s.current(e);
    expect(a.lastTouch?.gclid).toBeUndefined();
    expect(a.anonymousId).toBeUndefined();
    s.capture(e, "https://www.x.com/contact", "", false);
    expect(e.persistent.getItem(ATTR_KEY)).toBeNull();
  });

  it("discards tampered stored data", () => {
    const e = env();
    e.persistent.setItem(ATTR_KEY, JSON.stringify({ v: 3, anonymousId: "<script>", idExpiresAt: 9e15 }));
    const s = new AttributionStore(30);
    s.capture(e, "https://www.x.com/", "", true);
    expect(s.current(e).anonymousId).toBe("anon-12345678");
  });

  it("the Worker-side normalizer strips identifiers when consent is absent (defense in depth)", () => {
    const base = { submissionId: crypto.randomUUID(), formType: "contact", name: "Pat", email: "p@example.com", message: "Hello there friend.", consent: { contact: true } };
    const forged = { ...base, attribution: { consented: false, anonymousId: "abcdefgh1", firstTouch: { source: "google", gclid: "x" }, lastTouch: { source: "google", gclid: "y", msclkid: "z" } } };
    const lead = normalizeLead(LeadSubmissionSchema.parse(forged), "s", now);
    expect(lead.attribution.firstTouch).toBeUndefined();
    expect(lead.attribution.anonymousId).toBeUndefined();
    expect(lead.attribution.lastTouch).toEqual({ source: "google" });
  });
});

describe("pre-paint notice script", () => {
  // Runs the inline <head> script against a fake document/localStorage and reports whether it hid the notice.
  const run = (stored: string | null, maxAgeDays = 365) => {
    const attrs: Record<string, string> = {};
    const documentFake = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
    const storage = { getItem: () => stored };
    new Function("document", "localStorage", consentPrepaintScript(maxAgeDays))(documentFake, storage);
    return "data-consent-decided" in attrs;
  };
  const rec = (daysAgo: number, v = 3) => JSON.stringify({ v, analytics: "denied", ads: "denied", attribution: "granted", decidedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString() });

  it("hides the notice only for a valid, unexpired decision of the current version", () => {
    expect(run(rec(10))).toBe(true);
    expect(run(null)).toBe(false);
    expect(run(rec(400))).toBe(false);
    expect(run(rec(40), 30)).toBe(false);
    expect(run(rec(1, 2))).toBe(false);
    expect(run("{not json")).toBe(false);
    expect(run(JSON.stringify({ v: 3, analytics: "yes", ads: "denied", attribution: "denied", decidedAt: new Date().toISOString() }))).toBe(false);
  });
  it("agrees with readConsent on what counts as decided", () => {
    const policy: ConsentPolicy = { mode: "opt-in", maxAgeDays: 365, respectGpc: true };
    for (const r of [rec(10), rec(400), rec(1, 2)]) {
      const kv = { getItem: () => r, setItem: () => {}, removeItem: () => {} };
      expect(run(r)).toBe(readConsent(kv, policy, new Date()).decided);
    }
  });
});
