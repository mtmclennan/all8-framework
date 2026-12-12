import { CtaLink } from "@/components/conversion/CtaLink";
import { primaryPhone, site } from "@/lib/site";

/**
 * Two persistent actions on small screens. On pages that contain their own
 * form (an element with data-sticky-cta), AnalyticsProvider points the primary
 * action at that form with the page's contextual label.
 */
/** Two persistent actions on small screens. Hidden on desktop; reserved space prevents overlap with the footer. */
export function StickyMobileBar() {
  const cfg = site();
  if (!cfg.conversion.stickyMobileBar) return null;
  const phone = primaryPhone();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-2 border-t border-[var(--color-border)] bg-[var(--color-surface)] p-2 lg:hidden" role="region" aria-label="Quick contact">
      {phone && <CtaLink cta={{ id: "sticky_call", label: cfg.conversion.phoneCtaLabel, href: `tel:${phone.e164}`, kind: "call" }} variant="secondary" location="sticky_bar" className="h-full w-full px-3 text-sm" />}
      <span id="sticky-primary" className={`block ${phone ? "" : "col-span-2"}`}>
        <CtaLink cta={cfg.conversion.primary} location="sticky_bar" className="h-full w-full whitespace-normal px-3 text-center text-sm leading-tight" />
      </span>
    </div>
  );
}
