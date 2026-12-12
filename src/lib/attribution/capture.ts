import type { Attribution, Touch } from "../forms/core.ts";

/**
 * Consent-aware campaign attribution.
 *
 * - A "touch" is recorded when a visit arrives with campaign parameters or
 *   from an external referrer. Internal navigation never overwrites it.
 * - First touch is kept; last touch is replaced by each new touch. Each touch
 *   expires `days` after it was captured and is dropped on read.
 * - With attribution consent: localStorage for `days`. Without it: nothing is
 *   stored, click IDs (gclid, gbraid, wbraid, msclkid) and the anonymous id are
 *   dropped, and only this page view's non-identifying campaign labels
 *   (source/medium/campaign) are kept in memory. `days = 0` disables storage.
 * - Stored data is schema-validated on read; anything malformed or from an
 *   older version is discarded. Nothing personal is stored.
 */
const PARAMS = { utm_source: "source", utm_medium: "medium", utm_campaign: "campaign", utm_content: "content", utm_term: "term", gclid: "gclid", gbraid: "gbraid", wbraid: "wbraid", msclkid: "msclkid" } as const;
export const ATTR_KEY = "all8:attr";
const VERSION = 3;

export function parseTouch(href: string, referrer: string, now: Date): Touch | undefined {
  const url = new URL(href);
  const touch: Touch = {};
  let hasCampaign = false;
  for (const [param, field] of Object.entries(PARAMS)) {
    const v = url.searchParams.get(param)?.trim();
    if (v) {
      touch[field] = v.slice(0, field === "campaign" || field === "content" || field === "term" ? 150 : 200);
      hasCampaign = true;
    }
  }
  let externalRef: string | undefined;
  if (referrer) {
    try {
      const r = new URL(referrer);
      if (r.hostname !== url.hostname && (r.protocol === "https:" || r.protocol === "http:")) externalRef = (r.origin + r.pathname).slice(0, 300);
    } catch {
      /* ignore malformed referrer */
    }
  }
  if (!hasCampaign && !externalRef) return undefined;
  if (!touch.source && externalRef) {
    touch.source = new URL(externalRef).hostname;
    touch.medium = "referral";
  }
  if (!touch.medium && (touch.gclid || touch.gbraid || touch.wbraid || touch.msclkid)) touch.medium = "cpc";
  touch.landingPage = url.pathname.slice(0, 300);
  touch.referrer = externalRef;
  touch.capturedAt = now.toISOString();
  return touch;
}

type Stored = { v: number; anonymousId: string; idExpiresAt: number; firstTouch?: Touch; lastTouch?: Touch };

// Hand-written validation keeps zod out of every page's JavaScript.
const TOUCH_KEYS = new Set(["source", "medium", "campaign", "content", "term", "gclid", "gbraid", "wbraid", "msclkid", "landingPage", "referrer", "capturedAt"]);
function isTouch(t: unknown): t is Touch {
  if (t === undefined) return true;
  if (!t || typeof t !== "object" || Array.isArray(t)) return false;
  return Object.entries(t).every(([k, v]) => TOUCH_KEYS.has(k) && (v === undefined || (typeof v === "string" && v.length <= 300)));
}
function parseStored(v: unknown): Stored | undefined {
  if (!v || typeof v !== "object") return undefined;
  const s = v as Record<string, unknown>;
  if (s.v !== VERSION || typeof s.anonymousId !== "string" || !/^[a-z0-9-]{8,64}$/i.test(s.anonymousId) || typeof s.idExpiresAt !== "number") return undefined;
  if (!isTouch(s.firstTouch) || !isTouch(s.lastTouch)) return undefined;
  return s as unknown as Stored;
}
type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type AttributionEnv = {
  persistent?: KV; // localStorage
  session?: KV; // sessionStorage
  now: Date;
  randomId: () => string;
};

const expired = (t: Touch | undefined, now: Date, days: number) => !t?.capturedAt || now.getTime() - Date.parse(t.capturedAt) > days * 86_400_000;

function read(kv: KV | undefined, now: Date, days: number): Stored | undefined {
  if (!kv) return undefined;
  try {
    const raw = kv.getItem(ATTR_KEY);
    if (!raw) return undefined;
    const s = parseStored(JSON.parse(raw));
    if (!s) {
      kv.removeItem(ATTR_KEY);
      return undefined;
    }
    if (s.idExpiresAt <= now.getTime()) {
      kv.removeItem(ATTR_KEY);
      return undefined;
    }
    return { ...s, firstTouch: expired(s.firstTouch, now, days) ? undefined : s.firstTouch, lastTouch: expired(s.lastTouch, now, days) ? undefined : s.lastTouch };
  } catch {
    return undefined;
  }
}

function write(kv: KV | undefined, s: Stored) {
  try {
    kv?.setItem(ATTR_KEY, JSON.stringify(s));
  } catch {
    /* full or blocked */
  }
}

/** Removes advertising click IDs and keeps only coarse, non-identifying campaign labels. */
export function stripIdentifiers(t: Touch | undefined): Touch | undefined {
  if (!t) return undefined;
  const { source, medium, campaign, landingPage, capturedAt, referrer } = t;
  return { source, medium, campaign, landingPage, capturedAt, referrer: referrer ? new URL(referrer).origin : undefined };
}

export class AttributionStore {
  private memory: Stored | undefined;
  constructor(readonly days: number) {}

  /** Records the current visit. Call on every page load and again when consent changes. */
  capture(env: AttributionEnv, href: string, referrer: string, consented: boolean): Stored {
    const { now } = env;
    const persistent = consented && this.days > 0;
    const target = persistent ? env.persistent : undefined;
    const existing = consented ? (read(env.persistent, now, this.days) ?? this.memory) : undefined;
    const raw = parseTouch(href, referrer, now);
    const touch = consented ? raw : stripIdentifiers(raw);
    const lifetime = persistent ? this.days * 86_400_000 : 86_400_000;
    const next: Stored = {
      v: VERSION,
      anonymousId: existing?.anonymousId ?? env.randomId(),
      idExpiresAt: existing && existing.idExpiresAt > now.getTime() ? Math.max(existing.idExpiresAt, now.getTime() + (persistent ? lifetime : 0)) : now.getTime() + lifetime,
      firstTouch: existing?.firstTouch ?? touch,
      lastTouch: touch ?? existing?.lastTouch,
    };
    this.memory = consented ? next : { ...next, firstTouch: undefined };
    this.consented = consented;
    write(target, next);
    // Never leave a stored copy behind when consent is not (or no longer) granted.
    for (const kv of persistent ? [env.session] : [env.persistent, env.session]) {
      try {
        kv?.removeItem(ATTR_KEY);
      } catch {
        /* ignore */
      }
    }
    return this.memory;
  }

  private consented = false;

  /** Consent withdrawn: delete stored data and identifiers; keep only this page's non-identifying labels. */
  withdraw(env: AttributionEnv) {
    for (const kv of [env.persistent, env.session]) {
      try {
        kv?.removeItem(ATTR_KEY);
      } catch {
        /* ignore */
      }
    }
    this.consented = false;
    if (this.memory) this.memory = { ...this.memory, firstTouch: undefined, lastTouch: stripIdentifiers(this.memory.lastTouch) };
  }

  current(env: AttributionEnv, extra: { conversionPage?: string; campaignId?: string; landingPage?: string; variant?: string; experimentId?: string } = {}): Attribution {
    if (!this.consented) {
      return { lastTouch: stripIdentifiers(this.memory?.lastTouch), consented: false, ...extra } as Attribution;
    }
    const s = read(env.persistent, env.now, this.days) ?? this.memory;
    return { firstTouch: s?.firstTouch, lastTouch: s?.lastTouch, anonymousId: s?.anonymousId, consented: true, ...extra } as Attribution;
  }
}

// ------------------------------------------------------------- browser glue

let store = new AttributionStore(30);
const browserEnv = (): AttributionEnv => {
  const safe = (f: () => Storage) => {
    try {
      return f();
    } catch {
      return undefined;
    }
  };
  return { persistent: safe(() => window.localStorage), session: safe(() => window.sessionStorage), now: new Date(), randomId: () => crypto.randomUUID() };
};

export function captureAttribution(opts: { consented: boolean; days: number }) {
  if (store.days !== opts.days) store = new AttributionStore(opts.days);
  return store.capture(browserEnv(), window.location.href, document.referrer, opts.consented);
}
export function withdrawAttribution() {
  store.withdraw(browserEnv());
}
export function currentAttribution(extra: Parameters<AttributionStore["current"]>[1] = {}): Attribution {
  return store.current(browserEnv(), { conversionPage: typeof window !== "undefined" ? window.location.pathname : undefined, ...extra });
}
