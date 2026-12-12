import Link from "next/link";

import { PrivacyChoicesButton } from "@/components/analytics/PrivacyChoicesButton";
import { consentNeeded, linkActive, primaryEmail, primaryPhone, site } from "@/lib/site";

export function Footer() {
  const cfg = site();
  const phone = primaryPhone();
  const email = primaryEmail();
  const address = cfg.contact.addresses.value.find((a) => a.public);
  const groups = cfg.navigation.footer.map((g) => ({ ...g, links: g.links.filter((l) => linkActive(l.href)) })).filter((g) => g.links.length);
  return (
    <footer className="on-dark bg-[var(--color-surface-dark)] pb-24 text-[var(--color-on-dark)] lg:pb-0">
      <div className="container-site grid gap-10 py-12 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <p className="text-lg font-bold">{cfg.legalName.value}</p>
          {cfg.tagline && <p className="mt-1 opacity-85">{cfg.tagline}</p>}
          <address className="mt-4 grid gap-1 not-italic">
            {address && (
              <span>
                {address.streetAddress}, {address.addressLocality}, {address.addressRegion} {address.postalCode}
              </span>
            )}
            {phone && (
              <a href={`tel:${phone.e164}`} className="underline" data-track="click_phone" data-cta-id="footer_phone" data-cta-location="footer">{phone.display}</a>
            )}
            {email && (
              <a href={`mailto:${email.address}`} className="underline" data-track="click_email" data-cta-id="footer_email" data-cta-location="footer">{email.address}</a>
            )}
          </address>
          {cfg.storefronts.length > 0 && (
            <ul className="mt-4 grid gap-1">
              {cfg.storefronts.map((s) => (
                <li key={s.id}>
                  <a href={s.url} rel="noopener" className="underline" data-track="click_store" data-cta-id={`store_${s.id}`} data-cta-location="footer">{s.name}</a>
                </li>
              ))}
            </ul>
          )}
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <p className="font-bold">{g.title}</p>
            <ul className="mt-3 grid gap-2">
              {g.links.map((l) => (
                <li key={l.href}><Link href={l.href} className="underline-offset-4 hover:underline">{l.label}</Link></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/15">
        <div className="container-site flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
          <p className="opacity-85">© {new Date().getFullYear()} {cfg.legalName.value}</p>
          {consentNeeded(cfg) && <PrivacyChoicesButton className="min-h-11" />}
        </div>
      </div>
    </footer>
  );
}
