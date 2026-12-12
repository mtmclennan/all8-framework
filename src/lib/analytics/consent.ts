/**
 * Consent state, persistence and Google Consent Mode signalling.
 *
 * Categories
 *   essential   – always on: page delivery, forms, spam protection, this choice
 *   analytics   – GA4 and similar measurement
 *   ads         – advertising tags and conversion measurement
 *   attribution – storing campaign data across visits and forwarding click IDs
 *                 (gclid, msclkid…) and the anonymous id with an inquiry
 *
 * Model "opt-in": everything non-essential is denied until granted.
 * Model "notice": analytics granted by default with a visible notice and an
 * opt-out; ads and attribution stay denied until granted.
 * Basic Consent Mode (default): no Google tag loads until analytics or ads is
 * granted (enforced in AnalyticsProvider). GPC denies ads and attribution.
 * A stored choice expires after `maxAgeDays`; older record versions are ignored.
 * Pure functions take storage and clock as arguments so they are testable.
 */
export type ConsentValue = "granted" | "denied";
export type ConsentMode = "opt-in" | "notice";
export type Categories = { analytics: ConsentValue; ads: ConsentValue; attribution: ConsentValue };
export type ConsentState = Categories & { decided: boolean; decidedAt?: string; gpc: boolean };
type Stored = Categories & { v: number; decidedAt: string };

export const CONSENT_KEY = "all8:consent";
export const CONSENT_VERSION = 3;
export const CONSENT_EVENT = "all8:consent";
export const OPEN_PRIVACY_EVENT = "all8:open-privacy";

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type ConsentPolicy = { mode: ConsentMode; maxAgeDays: number; respectGpc: boolean };

const isVal = (v: unknown): v is ConsentValue => v === "granted" || v === "denied";

/**
 * Tiny inline script for <head>: marks <html data-consent-decided> before first
 * paint when a valid, unexpired decision is stored, so the server-rendered
 * privacy notice is hidden by CSS for returning visitors (no flash) and shown
 * immediately — without waiting for JavaScript — to new ones. Mirrors readConsent.
 */
export function consentPrepaintScript(maxAgeDays: number): string {
  const days = Math.max(1, Math.floor(maxAgeDays));
  return `try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(CONSENT_KEY)})||"null"),k=function(v){return v==="granted"||v==="denied"};if(c&&c.v===${CONSENT_VERSION}&&k(c.analytics)&&k(c.ads)&&k(c.attribution)&&Date.now()-Date.parse(c.decidedAt)<${days}*864e5)document.documentElement.setAttribute("data-consent-decided","")}catch(e){}`;
}
const gpcApplies = (policy: ConsentPolicy, gpc: boolean) => policy.respectGpc && gpc;

export function defaultConsent(policy: ConsentPolicy, gpc = false): ConsentState {
  return { analytics: policy.mode === "notice" && !gpcApplies(policy, gpc) ? "granted" : "denied", ads: "denied", attribution: "denied", decided: false, gpc };
}

function applyGpc(c: Categories, policy: ConsentPolicy, gpc: boolean): Categories {
  return gpcApplies(policy, gpc) ? { ...c, ads: "denied", attribution: "denied" } : c;
}

export function readConsent(storage: KV | undefined, policy: ConsentPolicy, now: Date, gpc = false): ConsentState {
  let stored: Stored | undefined;
  try {
    const raw = storage?.getItem(CONSENT_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Stored>;
      const valid = v.v === CONSENT_VERSION && isVal(v.analytics) && isVal(v.ads) && isVal(v.attribution) && typeof v.decidedAt === "string" && !Number.isNaN(Date.parse(v.decidedAt));
      const fresh = valid && now.getTime() - Date.parse(v.decidedAt!) < policy.maxAgeDays * 86_400_000;
      if (valid && fresh) stored = v as Stored;
      else storage?.removeItem(CONSENT_KEY);
    }
  } catch {
    /* unreadable storage → defaults */
  }
  if (!stored) return defaultConsent(policy, gpc);
  return { ...applyGpc(stored, policy, gpc), decided: true, decidedAt: stored.decidedAt, gpc };
}

export function writeConsent(storage: KV | undefined, choice: Categories, policy: ConsentPolicy, now: Date, gpc = false): ConsentState {
  const c = applyGpc(choice, policy, gpc);
  const rec: Stored = { v: CONSENT_VERSION, ...c, decidedAt: now.toISOString() };
  try {
    storage?.setItem(CONSENT_KEY, JSON.stringify(rec));
  } catch {
    /* blocked storage: the choice applies to this page view only */
  }
  return { ...c, decided: true, decidedAt: rec.decidedAt, gpc };
}

/** Google Consent Mode v2 signals for a state. */
export function googleSignals(s: Categories) {
  return { analytics_storage: s.analytics, ad_storage: s.ads, ad_user_data: s.ads, ad_personalization: s.ads };
}

// ------------------------------------------------------------- browser glue

let policy: ConsentPolicy = { mode: "opt-in", maxAgeDays: 365, respectGpc: true };
let current: ConsentState | undefined;

const local = (): KV | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};
const gpcSignal = () => typeof navigator !== "undefined" && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export function setConsentPolicy(p: ConsentPolicy) {
  if (JSON.stringify(p) !== JSON.stringify(policy)) current = undefined;
  policy = p;
}
export const consentPolicy = () => policy;

export function getConsent(): ConsentState {
  if (typeof window === "undefined") return defaultConsent(policy);
  current ??= readConsent(local(), policy, new Date(), gpcSignal());
  return current;
}

/** Cookies set by analytics/ads tags on this site's domain. */
const TRACKING_COOKIE = /^(_ga|_gid|_gat|_gcl_|_uet|_fbp|_fbc|li_|_li|AnalyticsSyncHistory|_clck|_clsk)/;

export function deleteTrackingCookies() {
  const host = window.location.hostname;
  const domains = ["", host, `.${host}`, `.${host.split(".").slice(-2).join(".")}`];
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0]?.trim();
    if (!name || !TRACKING_COOKIE.test(name)) continue;
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
  }
}

export function saveConsent(choice: Categories) {
  const before = getConsent();
  current = writeConsent(local(), choice, policy, new Date(), gpcSignal());
  gtag("consent", "update", googleSignals(current));
  if ((before.analytics === "granted" && current.analytics === "denied") || (before.ads === "granted" && current.ads === "denied")) deleteTrackingCookies();
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: current }));
}

/** Consent Mode commands must be pushed as an `arguments` object, exactly like gtag.js does. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function gtag(..._args: unknown[]) {
  window.dataLayer = window.dataLayer || [];
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer.push(arguments);
}

export function openPrivacyChoices() {
  window.dispatchEvent(new CustomEvent(OPEN_PRIVACY_EVENT));
}
