/**
 * Event taxonomy. One source of truth for names and meaning.
 * kind:
 *   diagnostic  – behaviour signals; never imported as conversions
 *   conversion  – a completed, confirmed business action on the website
 *   downstream  – sent from CRM/back office (offline conversions), never fired by the browser
 * See docs/analytics/event-specification.md.
 */
export const EVENTS = {
  page_view: { kind: "diagnostic", purpose: "Page traffic" },
  view_service: { kind: "diagnostic", purpose: "Service interest" },
  view_landing_page: { kind: "diagnostic", purpose: "Campaign destination" },
  click_cta: { kind: "diagnostic", purpose: "CTA engagement" },
  click_phone: { kind: "diagnostic", purpose: "Telephone contact intent — NOT a completed call" },
  click_email: { kind: "diagnostic", purpose: "Email contact intent" },
  form_start: { kind: "diagnostic", purpose: "Form engagement" },
  form_error: { kind: "diagnostic", purpose: "Form usability issues" },
  generate_lead: { kind: "conversion", purpose: "Inquiry durably captured by the server" },
  request_quote: { kind: "conversion", purpose: "Captured lead whose form type is a quote request" },
  schedule_appointment: { kind: "conversion", purpose: "Confirmed booking (booking integration only)" },
  file_download: { kind: "diagnostic", purpose: "Resource engagement" },
  click_store: { kind: "diagnostic", purpose: "External storefront referral" },
  qualified_lead: { kind: "downstream", purpose: "Qualified CRM opportunity" },
  quote_sent: { kind: "downstream", purpose: "Quotation issued" },
  deal_won: { kind: "downstream", purpose: "Successful commercial outcome" },
} as const;

export type EventName = keyof typeof EVENTS;
export type BrowserEventName = { [K in EventName]: (typeof EVENTS)[K]["kind"] extends "downstream" ? never : K }[EventName];

export type EventParams = Record<string, string | number | boolean | undefined>;

const PII_KEYS = /(^|_)(name|first|last|email|e_mail|phone|tel|mobile|address|street|postal|zip|message|comment|notes?|company)($|_)/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(?:\+?\d[\s().-]?){9,}/;

/**
 * Removes anything that could identify a person before an event leaves the
 * page. Keys that look like PII are dropped; values that look like an email
 * or phone number are dropped. Returns the cleaned params and what was removed.
 */
export function scrubParams(params: EventParams): { clean: EventParams; dropped: string[] } {
  const clean: EventParams = {};
  const dropped: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (PII_KEYS.test(k) && k !== "form_name" && k !== "service_name") {
      dropped.push(k);
      continue;
    }
    if (typeof v === "string" && (EMAIL.test(v) || PHONE.test(v.replace(/^tel:/, "")))) {
      dropped.push(k);
      continue;
    }
    clean[k] = typeof v === "string" ? v.slice(0, 100) : v;
  }
  return { clean, dropped };
}
