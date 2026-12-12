import { describe, expect, it } from "vitest";

import { LeadSubmissionSchema, normalizeLead } from "../src/lib/forms/schema";

const valid = {
  submissionId: "3f1d6f3e-2a7b-4c1e-9d2a-5b6c7d8e9f01",
  formType: "quote",
  name: "Pat Example",
  email: "pat@example.com",
  phone: "",
  message: "Move a 12,000 lb press across the plant floor.",
  consent: { contact: true },
};

describe("LeadSubmissionSchema", () => {
  it("accepts a minimal valid quote request", () => {
    const r = LeadSubmissionSchema.safeParse(valid);
    expect(r.success).toBe(true);
  });
  it("requires an email or a phone number", () => {
    const r = LeadSubmissionSchema.safeParse({ ...valid, email: "", phone: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["email"]);
  });
  it("accepts phone-only contact", () => {
    expect(LeadSubmissionSchema.safeParse({ ...valid, email: "", phone: "+1 (519) 555-0100" }).success).toBe(true);
  });
  it("requires contact consent", () => {
    expect(LeadSubmissionSchema.safeParse({ ...valid, consent: { contact: false } }).success).toBe(false);
  });
  it("rejects a non-UUID submission id and unknown form types", () => {
    expect(LeadSubmissionSchema.safeParse({ ...valid, submissionId: "1" }).success).toBe(false);
    expect(LeadSubmissionSchema.safeParse({ ...valid, formType: "spam" }).success).toBe(false);
  });
  it("treats blank optional fields as absent and normalizes", () => {
    const r = LeadSubmissionSchema.parse({ ...valid, company: "  ", attribution: { lastTouch: { source: "google", medium: "cpc" } } });
    const lead = normalizeLead(r, "sample", new Date("2026-12-12T12:00:00Z"));
    expect(lead.contact.company).toBeUndefined();
    expect(lead.contact.phone).toBeUndefined();
    expect(lead.attribution.lastTouch?.source).toBe("google");
    expect(lead.receivedAt).toBe("2026-12-12T12:00:00.000Z");
  });
});
