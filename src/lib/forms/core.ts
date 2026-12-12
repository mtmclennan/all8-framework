/**
 * Zod-free core of the lead/form contract, safe to ship to the browser.
 *
 * The browser uses these lightweight checks for instant feedback; the Worker
 * re-validates every submission with the full zod schema (schema.ts) and the
 * same form-definition rules, so nothing here is a security boundary.
 * schema.ts asserts at compile time that these types match the zod schemas.
 */
export const FormTypes = ["contact", "quote", "assessment", "callback", "equipment-sale", "equipment-purchase", "rental", "partnership", "employment"] as const;
export type FormType = (typeof FormTypes)[number];

/** Hidden field bots fill. Real users never see it. */
export const HONEYPOT_FIELD = "company_website";

export type Touch = {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  msclkid?: string;
  landingPage?: string;
  referrer?: string;
  capturedAt?: string;
};

export type Attribution = {
  firstTouch?: Touch;
  lastTouch?: Touch;
  conversionPage?: string;
  anonymousId?: string;
  campaignId?: string;
  landingPage?: string;
  variant?: string;
  experimentId?: string;
  consented: boolean;
};

export type NormalizedLead = {
  id: string;
  receivedAt: string;
  siteId: string;
  formType: FormType;
  contact: { name: string; email?: string; phone?: string; company?: string; preferredContact: "email" | "phone" | "either" };
  request: { service?: string; siteLocation?: string; timing?: string; message: string };
  details: Record<string, string>;
  uploads: string[];
  consent: { contact: true; marketing: boolean };
  attribution: Attribution;
};

// ------------------------------------------------------------- form definitions

export const StandardFields = ["company", "phone", "service", "siteLocation", "timing", "preferredContact", "uploads"] as const;
export type StandardField = (typeof StandardFields)[number];
export type FieldMode = "hidden" | "optional" | "required";
export type CustomField = { key: string; label: string; type: "text" | "select" | "number"; required: boolean; options?: string[]; maxLength: number; help?: string };
export type FormDefinition = { submitLabel?: string; messageLabel?: string; messageHelp?: string; fields: Partial<Record<StandardField, FieldMode>>; custom: CustomField[] };
export type FormDefinitions = Partial<Record<FormType, FormDefinition>>;

const PROJECT: FormType[] = ["quote", "assessment", "rental", "equipment-sale", "equipment-purchase"];
const DEFAULT_LABELS: Partial<Record<FormType, { submit: string; message: string; help?: string }>> = {
  quote: { submit: "Send quote request", message: "What do you need done?", help: "Equipment, approximate size or weight, and anything unusual about the site." },
  assessment: { submit: "Request an assessment", message: "What should we look at?", help: "Describe the site and what you're planning." },
  "equipment-sale": { submit: "Send equipment details", message: "What are you selling?", help: "Manufacturer, model or part numbers, quantity and condition." },
  "equipment-purchase": { submit: "Send request", message: "What are you looking for?", help: "Manufacturer and part number, quantity and when you need it." },
  callback: { submit: "Request a callback", message: "What's it about, and when is a good time to call?" },
  contact: { submit: "Send message", message: "How can we help?" },
};

export type ResolvedForm = {
  formType: FormType;
  submitLabel: string;
  messageLabel: string;
  messageHelp?: string;
  fields: Record<StandardField, FieldMode>;
  custom: CustomField[];
};

export function resolveForm(formType: FormType, defs: FormDefinitions = {}): ResolvedForm {
  const d = defs[formType];
  const project = PROJECT.includes(formType);
  const fields: Record<StandardField, FieldMode> = {
    company: "optional",
    phone: "optional",
    service: project || formType === "contact" ? "optional" : "hidden",
    siteLocation: project ? "optional" : "hidden",
    timing: project ? "optional" : "hidden",
    preferredContact: "optional",
    uploads: "hidden",
    ...(d?.fields ?? {}),
  };
  const labels = DEFAULT_LABELS[formType] ?? DEFAULT_LABELS.contact!;
  return { formType, submitLabel: d?.submitLabel ?? labels.submit, messageLabel: d?.messageLabel ?? labels.message, messageHelp: d?.messageHelp ?? labels.help, fields, custom: d?.custom ?? [] };
}

/** Enforcement of a resolved definition (browser and Worker). Returns field errors. */
export function checkAgainstDefinition(lead: Pick<NormalizedLead, "contact" | "request" | "details" | "uploads">, form: ResolvedForm, allowedServices?: string[]): Record<string, string> {
  const e: Record<string, string> = {};
  const values: Record<StandardField, unknown> = {
    company: lead.contact.company,
    phone: lead.contact.phone,
    service: lead.request.service,
    siteLocation: lead.request.siteLocation,
    timing: lead.request.timing,
    preferredContact: lead.contact.preferredContact,
    uploads: lead.uploads.length ? lead.uploads : undefined,
  };
  for (const f of StandardFields) {
    const mode = form.fields[f];
    if (mode === "required" && !values[f]) e[f] = "This field is required";
    if (mode === "hidden" && f !== "preferredContact" && values[f]) e[f] = "This field is not accepted on this form";
  }
  if (allowedServices && lead.request.service && !allowedServices.includes(lead.request.service)) e.service = "Choose a service from the list";
  const defined = new Map(form.custom.map((c) => [c.key, c]));
  for (const k of Object.keys(lead.details)) if (!defined.has(k)) e[`details.${k}`] = "Unknown field";
  for (const c of form.custom) {
    const v = lead.details[c.key];
    if (c.required && !v) e[`details.${c.key}`] = `${c.label} is required`;
    if (!v) continue;
    if (v.length > c.maxLength) e[`details.${c.key}`] = `${c.label} is too long`;
    if (c.type === "select" && !c.options?.includes(v)) e[`details.${c.key}`] = `Choose an option for ${c.label}`;
    if (c.type === "number" && !/^\d+(\.\d+)?$/.test(v)) e[`details.${c.key}`] = `${c.label} must be a number`;
  }
  return e;
}

// ------------------------------------------------------------- browser checks

export type ClientPayload = {
  name: string;
  email: string;
  phone: string;
  message: string;
  consent: boolean;
  company: string;
  service?: string;
  siteLocation: string;
  timing: string;
  preferredContact: "email" | "phone" | "either";
  details: Record<string, string>;
  uploads: string[];
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+()\d\s.-]{7,40}$/;

/** Mirrors the zod schema's user-facing rules (lengths, formats, email-or-phone, consent). */
export function clientValidate(p: ClientPayload, form: ResolvedForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (p.name.trim().length < 2) e.name = "Please enter your name";
  if (p.email && (!EMAIL.test(p.email) || p.email.length > 200)) e.email = "Enter a valid email address";
  if (p.phone && !PHONE.test(p.phone.trim())) e.phone = "Enter a valid phone number";
  if (!p.email && !p.phone) e.email ??= "Enter an email address or a phone number";
  if (p.message.trim().length < 10) e.message = "Please add a few details (at least 10 characters)";
  if (p.message.length > 5000) e.message = "Please keep the message under 5,000 characters";
  if (!p.consent) e["consent.contact"] = "Please confirm we may contact you about this request";
  const lead = {
    contact: { name: p.name, email: p.email || undefined, phone: p.phone || undefined, company: p.company.trim() || undefined, preferredContact: p.preferredContact },
    request: { service: p.service, siteLocation: p.siteLocation.trim() || undefined, timing: p.timing.trim() || undefined, message: p.message },
    details: p.details,
    uploads: p.uploads,
  };
  return { ...checkAgainstDefinition(lead, form), ...e };
}
