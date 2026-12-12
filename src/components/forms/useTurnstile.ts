"use client";

import { useCallback, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
    };
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
let scriptPromise: Promise<void> | undefined;

function loadScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile_load_failed"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Cloudflare Turnstile, loaded only when a visitor starts a form so it costs
 * nothing on page load. Without a site key (local development) it is inert and
 * the Worker skips verification outside production.
 */
export function useTurnstile() {
  const ref = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(null);

  const load = useCallback(() => {
    if (!SITE_KEY || widget.current) return;
    loadScript()
      .then(() => {
        if (!ref.current || !window.turnstile || widget.current) return;
        widget.current = window.turnstile.render(ref.current, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          callback: (t: string) => (tokenRef.current = t),
          "expired-callback": () => (tokenRef.current = null),
        });
      })
      .catch(() => {
        /* The Worker rejects the submission without a token and the form shows the fallback contact details. */
      });
  }, []);

  return {
    ref,
    load,
    token: () => tokenRef.current,
    reset: () => {
      tokenRef.current = null;
      if (widget.current) window.turnstile?.reset(widget.current);
    },
  };
}
