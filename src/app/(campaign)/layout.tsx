import type { ReactNode } from "react";
import Link from "next/link";
import { Phone } from "@/components/icons";

import { PrivacyChoicesButton } from "@/components/analytics/PrivacyChoicesButton";
import { consentNeeded, primaryPhone, site } from "@/lib/site";

/**
 * Campaign chrome: no main navigation competing with the single conversion
 * goal, but the logo, phone number, business details and privacy link stay.
 */
export default function CampaignLayout({ children }: { children: ReactNode }) {
  const cfg = site();
  const phone = primaryPhone();
  const address = cfg.contact.addresses.value.find((a) => a.public);
  return (
    <>
      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="container-site flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
          <Link href="/" aria-label={`${cfg.publicName} home`}>
            <img src={cfg.brand.logo.src} alt="" width={cfg.brand.logo.width} height={cfg.brand.logo.height} className="h-[40px] w-auto max-w-[55vw] object-contain object-left" />
          </Link>
          {phone && (
            <a href={`tel:${phone.e164}`} className="btn btn-secondary" data-track="click_phone" data-cta-id="lp_header_phone" data-cta-location="lp_header">
              <Phone aria-hidden="true" className="size-4" /> {phone.display}
            </a>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">{children}</main>
      <footer className="border-t border-[var(--color-border)] py-8 text-sm text-[var(--color-ink-muted)]">
        <div className="container-site flex flex-wrap justify-between gap-4">
          <p>
            {cfg.legalName.value}
            {address && ` · ${address.addressLocality}, ${address.addressRegion}`}
          </p>
          <p className="flex flex-wrap items-center gap-4"><Link className="underline" href="/privacy">Privacy</Link>{consentNeeded(cfg) && <PrivacyChoicesButton className="min-h-11 underline" />}<Link className="underline" href="/">Main website</Link></p>
        </div>
      </footer>
    </>
  );
}
