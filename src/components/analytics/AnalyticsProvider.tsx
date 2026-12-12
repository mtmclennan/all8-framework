"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { track } from "@/lib/analytics/client";
import { CONSENT_EVENT, getConsent, googleSignals, gtag, setConsentPolicy, type ConsentPolicy } from "@/lib/analytics/consent";
import { captureAttribution, withdrawAttribution } from "@/lib/attribution/capture";

type Props = { policy: ConsentPolicy; googleMode: "basic" | "advanced"; gtmId?: string; loadTags: boolean; attributionDays: number };

let gtmLoaded = false;

function loadGtm(id: string) {
  if (gtmLoaded) return;
  gtmLoaded = true;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}

/**
 * Consent-enforcing analytics bootstrap.
 * - Pushes Consent Mode defaults before anything else.
 * - Basic mode (default): GTM is not requested at all until analytics or ads
 *   consent is granted — enforced at the network level, not just by tags.
 * - Production only; previews never load tags.
 * - Captures campaign attribution according to attribution consent.
 * - Records clicks on any [data-track] element via one delegated listener.
 */
export function AnalyticsProvider({ policy, googleMode, gtmId, loadTags, attributionDays }: Props) {
  const pathname = usePathname();

  useEffect(() => {
    setConsentPolicy(policy);
    const c = getConsent();
    gtag("consent", "default", { ...googleSignals(c), wait_for_update: 500 });
    captureAttribution({ consented: c.attribution === "granted", days: attributionDays });

    const maybeLoad = () => {
      const now = getConsent();
      const allowed = googleMode === "advanced" || now.analytics === "granted" || now.ads === "granted";
      if (loadTags && gtmId && allowed) {
        const start = () => loadGtm(gtmId);
        if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 3000 });
        else setTimeout(start, 1500);
      }
    };
    maybeLoad();

    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>("[data-track]");
      if (!el) return;
      track(el.dataset.track as Parameters<typeof track>[0], { cta_id: el.dataset.ctaId, cta_location: el.dataset.ctaLocation });
    };
    const onConsent = () => {
      const now = getConsent();
      if (now.attribution === "granted") captureAttribution({ consented: true, days: attributionDays });
      else withdrawAttribution();
      maybeLoad();
    };
    document.addEventListener("click", onClick);
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener(CONSENT_EVENT, onConsent);
    };
  }, [policy, googleMode, gtmId, loadTags, attributionDays]);

  useEffect(() => {
    // Contextual sticky CTA: jump to the on-page form instead of leaving the page.
    const target = document.querySelector<HTMLElement>("[data-sticky-cta]");
    const link = document.querySelector<HTMLAnchorElement>("#sticky-primary a");
    if (link && !link.dataset.defaultHref) {
      link.dataset.defaultHref = link.getAttribute("href") ?? "";
      link.dataset.defaultLabel = link.firstChild?.textContent ?? "";
    }
    if (link) {
      link.setAttribute("href", target ? `#${target.id}` : (link.dataset.defaultHref ?? ""));
      if (link.firstChild) link.firstChild.textContent = (target?.dataset.stickyCta || link.dataset.defaultLabel) ?? "";
    }
    track("page_view", { page_title: document.title });
    const marker = document.querySelector<HTMLElement>("[data-page-event]");
    if (marker?.dataset.pageEvent === "view_service" || marker?.dataset.pageEvent === "view_landing_page") {
      track(marker.dataset.pageEvent, { item_id: marker.dataset.itemId, campaign_id: marker.dataset.campaignId, variant: marker.dataset.variant });
    }
  }, [pathname]);

  return null;
}
