import Link from "next/link";
import { ArrowRight, Phone } from "@/components/icons";

import type { Cta } from "@/lib/site/schema";

/**
 * A conversion link. Analytics are attached declaratively with data-track
 * attributes and recorded by the AnalyticsProvider's delegated listener, so
 * these stay server components with zero client JavaScript.
 */
export function CtaLink({ cta, variant = "primary", className = "", location }: { cta: Cta; variant?: "primary" | "secondary"; className?: string; location: string }) {
  const cls = `btn ${variant === "primary" ? "btn-primary" : "btn-secondary"} ${className}`;
  const isPhone = cta.href.startsWith("tel:");
  const isExternal = /^https?:\/\//.test(cta.href);
  const trackEvent = isPhone ? "click_phone" : cta.kind === "external" ? "click_store" : "click_cta";
  const data = { "data-track": trackEvent, "data-cta-id": cta.id, "data-cta-location": location };
  if (isPhone || isExternal) {
    return (
      <a href={cta.href} className={cls} {...data} {...(isExternal ? { rel: "noopener" } : {})}>
        {isPhone && <Phone aria-hidden="true" className="size-4" />}
        {cta.label}
      </a>
    );
  }
  return (
    <Link href={cta.href} className={cls} {...data}>
      {cta.label}
      <ArrowRight aria-hidden="true" className="size-4" />
    </Link>
  );
}
