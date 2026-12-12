"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { CONSENT_EVENT, getConsent, OPEN_PRIVACY_EVENT, saveConsent, type ConsentMode } from "@/lib/analytics/consent";

const subscribe = (cb: () => void) => {
  window.addEventListener(CONSENT_EVENT, cb);
  return () => window.removeEventListener(CONSENT_EVENT, cb);
};

type Purposes = { analytics: boolean; ads: boolean; attribution: boolean };
const g = (b: boolean): "granted" | "denied" => (b ? "granted" : "denied");

/**
 * Privacy notice + persistent per-category preferences.
 * - First visit: a non-blocking notice with equal-weight "Accept all",
 *   "Reject all" and "Choose" actions. Forms and the site work either way.
 * - Any time: "Privacy choices" (footer) opens a dialog showing the current
 *   state, with a toggle per configured category.
 */
export function PrivacyChoices({ mode, categories, privacyHref }: { mode: ConsentMode; categories: { analytics: boolean; ads: boolean; attribution: boolean }; privacyHref: string }) {
  // Server snapshot "false": the notice is in the static HTML, so it paints with the page instead of
  // after hydration. Returning visitors never see it: the head script hides it before first paint.
  const decided = useSyncExternalStore(subscribe, () => getConsent().decided, () => false);
  const [hidden, setHidden] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Purposes & { gpc: boolean }>({ analytics: false, ads: false, attribution: false, gpc: false });
  const id = useId();

  const open = () => {
    const c = getConsent();
    setDraft({ analytics: c.analytics === "granted", ads: c.ads === "granted", attribution: c.attribution === "granted", gpc: c.gpc });
    dialog.current?.showModal();
  };
  useEffect(() => {
    window.addEventListener(OPEN_PRIVACY_EVENT, open);
    return () => window.removeEventListener(OPEN_PRIVACY_EVENT, open);
  }, []);

  const apply = (p: Purposes) => {
    saveConsent({ analytics: g(p.analytics && categories.analytics), ads: g(p.ads && categories.ads), attribution: g(p.attribution && categories.attribution) });
    setHidden(true);
    dialog.current?.close();
  };
  const all = { analytics: true, ads: true, attribution: true };
  const none = { analytics: false, ads: false, attribution: false };

  const toggle = (key: keyof Purposes, label: string, help: string, disabled = false) => (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="mt-1 size-5 shrink-0" checked={draft[key]} disabled={disabled} onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })} />
      <span><span className="font-semibold">{label}</span><span className="block text-sm text-[var(--color-ink-muted)]">{help}</span></span>
    </label>
  );

  return (
    <>
      {!decided && !hidden && (
        <section aria-label="Privacy notice" data-privacy-notice="" className="fixed inset-x-2 bottom-20 z-50 mx-auto max-w-2xl rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-[var(--color-ink)] shadow-xl lg:bottom-4">
          <p className="text-sm">
            {mode === "opt-in"
              ? "We'd like to use optional analytics and campaign measurement. They stay off unless you allow them; the site and forms work either way."
              : "We use analytics to understand how this site is used. Optional advertising and campaign measurement stay off unless you allow them."}{" "}
            <a href={privacyHref} className="underline">Privacy policy</a>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => apply(all)}>Accept all</button>
            <button type="button" className="btn btn-secondary" onClick={() => apply(none)}>Reject all</button>
            <button type="button" className="btn btn-secondary" onClick={open}>Choose</button>
          </div>
        </section>
      )}
      <dialog ref={dialog} aria-labelledby={`${id}-title`} className="m-auto w-[min(92vw,32rem)] rounded-lg border border-[var(--color-border)] p-0 text-[var(--color-ink)] backdrop:bg-black/50">
        <form method="dialog" className="grid gap-5 p-6" onSubmit={(e) => (e.preventDefault(), apply(draft))}>
          <h2 id={`${id}-title`} className="text-xl font-bold">Privacy choices</h2>
          <p className="text-sm text-[var(--color-ink-muted)]">
            <span className="font-semibold text-[var(--color-ink)]">Essential</span> — always on: delivering pages, sending forms, spam protection and remembering these choices.
          </p>
          {categories.analytics && toggle("analytics", "Analytics", "Counts visits and how pages are used.")}
          {categories.ads && toggle("ads", "Advertising", draft.gpc ? "Off because your browser sends a Global Privacy Control signal." : "Lets ad platforms measure which ads led to an inquiry.", draft.gpc)}
          {categories.attribution && toggle("attribution", "Campaign attribution", draft.gpc ? "Off because your browser sends a Global Privacy Control signal." : "Remembers which campaign or ad brought you here and includes it with an inquiry you send.", draft.gpc)}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary">Save choices</button>
            <button type="button" className="btn btn-secondary" onClick={() => apply(none)}>Reject all</button>
          </div>
          <a href={privacyHref} className="text-sm underline">Read the privacy policy</a>
        </form>
      </dialog>
    </>
  );
}
