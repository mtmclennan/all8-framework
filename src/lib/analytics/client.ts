import { scrubParams, type BrowserEventName, type EventParams } from "./events";
import { getConsent } from "./consent";

declare global {
  interface Window {
    dataLayer?: unknown[];
    __all8Debug?: boolean;
  }
}

/**
 * The only function components call to record analytics. It pushes to the
 * GTM dataLayer (GTM owns vendor tags) after consent and PII checks.
 * Nothing is sent when analytics consent has not been granted.
 */
export function track(event: BrowserEventName, params: EventParams = {}): void {
  if (typeof window === "undefined") return;
  if (getConsent().analytics !== "granted") return;
  const { clean, dropped } = scrubParams({ page_path: window.location.pathname, ...params });
  if (dropped.length && window.__all8Debug) console.warn(`[analytics] dropped PII-like params from ${event}:`, dropped);
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...clean });
}

/** Conversions fire once per submission id, only after the server confirmed capture. */
const fired = new Set<string>();
export function trackConversionOnce(event: "generate_lead" | "request_quote", submissionId: string, params: EventParams = {}) {
  const key = `${event}:${submissionId}`;
  if (fired.has(key)) return;
  try {
    if (sessionStorage.getItem(`all8:conv:${key}`)) return;
    sessionStorage.setItem(`all8:conv:${key}`, "1");
  } catch {
    /* storage unavailable: in-memory guard still applies */
  }
  fired.add(key);
  track(event, params);
}
