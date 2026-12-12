import { describe, expect, it } from "vitest";
import { parseTouch } from "../src/lib/attribution/capture";

import { EVENTS, scrubParams } from "../src/lib/analytics/events";


describe("analytics PII guard", () => {
  it("drops PII-like keys and values", () => {
    const { clean, dropped } = scrubParams({ cta_id: "hero", email: "a@b.co", user_name: "Pat", note: "x", link_url: "tel:+15195550100", page_path: "/services" });
    expect(clean).toEqual({ cta_id: "hero", page_path: "/services" });
    expect(dropped.sort()).toEqual(["email", "link_url", "note", "user_name"]);
  });
  it("keeps whitelisted descriptive keys", () => {
    expect(scrubParams({ form_name: "quote", service_name: "rigging" }).clean).toEqual({ form_name: "quote", service_name: "rigging" });
  });
  it("classifies click_phone as diagnostic, never a conversion", () => {
    expect(EVENTS.click_phone.kind).toBe("diagnostic");
    expect(EVENTS.generate_lead.kind).toBe("conversion");
    expect(EVENTS.deal_won.kind).toBe("downstream");
  });
});

describe("attribution parsing", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  it("captures UTM and click ids", () => {
    expect(parseTouch("https://www.x.com/lp/a?utm_source=google&utm_medium=cpc&utm_campaign=rig&gclid=abc", "", now)).toMatchObject({ source: "google", medium: "cpc", campaign: "rig", gclid: "abc", landingPage: "/lp/a" });
  });
  it("infers cpc from a click id alone and referral from an external referrer", () => {
    expect(parseTouch("https://www.x.com/?msclkid=1", "", now)?.medium).toBe("cpc");
    expect(parseTouch("https://www.x.com/", "https://www.linkedin.com/feed/", now)).toMatchObject({ source: "www.linkedin.com", medium: "referral" });
  });
  it("ignores internal navigation, direct visits and non-web referrers", () => {
    expect(parseTouch("https://www.x.com/about", "https://www.x.com/", now)).toBeUndefined();
    expect(parseTouch("https://www.x.com/about", "", now)).toBeUndefined();
    expect(parseTouch("https://www.x.com/about", "android-app://com.example", now)).toBeUndefined();
  });
});
