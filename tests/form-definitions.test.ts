import { describe, expect, it } from "vitest";

import { checkAgainstDefinition, FormDefinitionsSchema, resolveForm } from "../src/lib/forms/definitions";
import { LeadSubmissionSchema, normalizeLead } from "../src/lib/forms/schema";

const lead = (over: Record<string, unknown> = {}) =>
  normalizeLead(LeadSubmissionSchema.parse({ submissionId: crypto.randomUUID(), formType: "quote", name: "Pat", email: "p@example.com", message: "Need a press moved in March.", consent: { contact: true }, ...over }), "x", new Date(0));

describe("configurable form definitions", () => {
  const defs = FormDefinitionsSchema.parse({
    quote: { fields: { phone: "required", uploads: "optional" }, custom: [{ key: "machineWeight", label: "Machine weight (lb)", type: "number", required: true }, { key: "access", label: "Access", type: "select", options: ["Dock", "Ground level"] }] },
  });
  const form = resolveForm("quote", defs);

  it("applies defaults per form type", () => {
    expect(resolveForm("contact").fields.siteLocation).toBe("hidden");
    expect(resolveForm("quote").fields.siteLocation).toBe("optional");
    expect(resolveForm("quote").submitLabel).toBe("Send quote request");
  });
  it("enforces required standard and custom fields", () => {
    expect(checkAgainstDefinition(lead(), form)).toMatchObject({ phone: "This field is required", "details.machineWeight": "Machine weight (lb) is required" });
    expect(checkAgainstDefinition(lead({ phone: "5195550100", details: { machineWeight: "12000" } }), form)).toEqual({});
  });
  it("validates select options, numbers and unknown keys", () => {
    const e = checkAgainstDefinition(lead({ phone: "5195550100", details: { machineWeight: "heavy", access: "Roof", hacked: "1" } }), form);
    expect(Object.keys(e).sort()).toEqual(["details.access", "details.hacked", "details.machineWeight"]);
  });
  it("rejects values for hidden fields and services outside the list", () => {
    const contact = resolveForm("contact");
    expect(checkAgainstDefinition(lead({ siteLocation: "Brantford" }), contact)).toHaveProperty("siteLocation");
    expect(checkAgainstDefinition(lead({ phone: "5195550100", service: "made-up", details: { machineWeight: "1" } }), form, ["rigging"])).toHaveProperty("service");
  });
  it("rejects invalid definitions", () => {
    expect(FormDefinitionsSchema.safeParse({ quote: { custom: [{ key: "phone", label: "Phone again", type: "text" }] } }).success).toBe(false);
    expect(FormDefinitionsSchema.safeParse({ quote: { custom: [{ key: "access", label: "Access", type: "select" }] } }).success).toBe(false);
  });
});
