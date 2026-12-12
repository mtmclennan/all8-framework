import { z } from "zod";

/**
 * Lead submission contract shared by the browser form and the Worker.
 * The Worker re-validates everything; the browser copy only drives UX.
 * No imports from Next.js or the site config: this file is bundled into the Worker.
 */

import { FormTypes, HONEYPOT_FIELD, type Attribution, type NormalizedLead, type Touch } from "./core.ts";

export { FormTypes, HONEYPOT_FIELD, type Attribution, type FormType, type NormalizedLead, type Touch } from "./core.ts";

const clean = (max: number) => z.string().trim().max(max);
/** Optional text where an empty string means "not provided". */
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());

export const TouchSchema = z.object({
  source: optionalText(100),
  medium: optionalText(100),
  campaign: optionalText(150),
  content: optionalText(150),
  term: optionalText(150),
  gclid: optionalText(200),
  gbraid: optionalText(200),
  wbraid: optionalText(200),
  msclkid: optionalText(200),
  landingPage: optionalText(300),
  referrer: optionalText(300),
  capturedAt: z.iso.datetime().optional(),
});
// Compile-time guarantee that the zod schema and the browser-side type agree.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const _touchMatches: Same<z.output<typeof TouchSchema>, Touch> = true;

export const AttributionSchema = z.object({
  firstTouch: TouchSchema.optional(),
  lastTouch: TouchSchema.optional(),
  conversionPage: optionalText(300),
  /** Random, non-identifying id; never derived from personal data. */
  anonymousId: z.string().regex(/^[a-z0-9-]{8,64}$/i).optional(),
  campaignId: optionalText(100),
  /** Landing page slug and variant the visitor converted on (campaign testing). */
  landingPage: optionalText(100),
  variant: optionalText(40),
  experimentId: optionalText(100),
  /** Whether the visitor granted attribution consent. Without it, identifiers are stripped server-side too. */
  consented: z.boolean().default(false),
});
export const _attributionMatches: Same<z.output<typeof AttributionSchema>, Attribution> = true;


export const LeadSubmissionSchema = z
  .object({
    submissionId: z.uuid(),
    formType: z.enum(FormTypes),
    name: clean(120).min(2, "Please enter your name"),
    email: z.union([z.email("Enter a valid email address").max(200), z.literal("")]).optional(),
    phone: z
      .union([clean(40).regex(/^[+()\d\s.-]{7,40}$/, "Enter a valid phone number"), z.literal("")])
      .optional(),
    company: optionalText(160),
    service: optionalText(80),
    siteLocation: optionalText(200),
    timing: optionalText(120),
    message: clean(5000).min(10, "Please add a few details (at least 10 characters)"),
    preferredContact: z.enum(["email", "phone", "either"]).default("either"),
    consent: z.object({
      contact: z.literal(true, { error: "Please confirm we may contact you about this request" }),
      marketing: z.boolean().default(false),
    }),
    attribution: AttributionSchema.default({ consented: false }),
    /** Values of site-configured custom fields (see definitions.ts). */
    details: z.record(z.string().regex(/^[a-z][a-zA-Z0-9]{1,30}$/), z.string().trim().max(500)).default({}).refine((d) => Object.keys(d).length <= 8, "Too many fields"),
    /** Upload ids returned by /api/uploads for this submission. */
    uploads: z.array(z.string().regex(/^[a-f0-9-]{36}$/)).max(10).default([]),
    turnstileToken: z.string().max(4096).optional(),
    [HONEYPOT_FIELD]: z.string().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.email && !v.phone) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "Enter an email address or a phone number" });
    }
  });

export type LeadSubmissionInput = z.input<typeof LeadSubmissionSchema>;
export type LeadSubmission = z.output<typeof LeadSubmissionSchema>;

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}


const CLICK_IDS = ["gclid", "gbraid", "wbraid", "msclkid"] as const;
/** Defense in depth: drop click IDs, the anonymous id and cross-visit history when consent was not given. */
export function withoutIdentifiers(a: Attribution): Attribution {
  const strip = (t?: Touch) => {
    if (!t) return undefined;
    const c = { ...t };
    for (const k of CLICK_IDS) delete c[k];
    return c;
  };
  return { ...a, firstTouch: undefined, lastTouch: strip(a.lastTouch), anonymousId: undefined, consented: false };
}

export function normalizeLead(s: LeadSubmission, siteId: string, receivedAt: Date): NormalizedLead {
  return {
    id: s.submissionId,
    receivedAt: receivedAt.toISOString(),
    siteId,
    formType: s.formType,
    contact: { name: s.name, email: s.email || undefined, phone: s.phone || undefined, company: s.company, preferredContact: s.preferredContact },
    request: { service: s.service, siteLocation: s.siteLocation, timing: s.timing, message: s.message },
    details: Object.fromEntries(Object.entries(s.details).filter(([, v]) => v !== "")),
    uploads: s.uploads,
    consent: { contact: true, marketing: s.consent.marketing },
    attribution: s.attribution.consented ? s.attribution : withoutIdentifiers(s.attribution),
  };
}
