import Link from "next/link";
import { Menu, Phone, X } from "@/components/icons";

import { CtaLink } from "@/components/conversion/CtaLink";
import { linkActive, primaryPhone, site } from "@/lib/site";

/**
 * Server-rendered header. The mobile menu is a native <details> disclosure,
 * so navigation works without JavaScript and adds no hydration cost.
 */
export function Header() {
  const cfg = site();
  const nav = cfg.navigation.main.filter((l) => linkActive(l.href));
  const phone = primaryPhone();
  const dark = cfg.layout.headerStyle === "dark";
  const logo = dark && cfg.brand.logoOnDark ? cfg.brand.logoOnDark : cfg.brand.logo;
  return (
    <header className={`sticky top-0 z-40 border-b ${dark ? "on-dark border-white/10 bg-[var(--color-surface-dark)] text-[var(--color-on-dark)]" : "border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur"}`}>
      <div className="container-site flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
        <Link href="/" className="flex min-w-0 items-center" aria-label={`${cfg.publicName} home`}>
          <img src={logo.src} alt="" width={logo.width} height={logo.height} className={`h-[40px] w-auto max-w-[55vw] object-contain object-left ${dark && !cfg.brand.logoOnDark ? "rounded bg-white px-2 py-1" : ""}`} />
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center flex-wrap gap-x-5 gap-y-1 font-semibold">
            {nav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={`py-2 hover:underline ${dark ? "" : "hover:text-[var(--color-brand-strong)]"}`}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          {phone && (
            <a href={`tel:${phone.e164}`} className="hidden items-center gap-2 whitespace-nowrap font-semibold hover:underline xl:flex" data-track="click_phone" data-cta-id="header_phone" data-cta-location="header">
              <Phone aria-hidden="true" className="size-4" />
              {phone.display}
            </a>
          )}
          <CtaLink cta={cfg.conversion.primary} location="header" />
        </div>
        <details className="group lg:hidden">
          <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded border border-[var(--color-border)]" aria-label="Menu">
            <Menu aria-hidden="true" className="size-6 group-open:hidden" />
            <X aria-hidden="true" className="hidden size-6 group-open:block" />
          </summary>
          <div className="absolute inset-x-0 top-full border-b border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-lg">
            <nav aria-label="Mobile" className="container-site py-4">
              <ul className="grid gap-1 text-lg font-semibold">
                {nav.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="block py-3">{l.label}</Link>
                  </li>
                ))}
              </ul>
              <div className="mt-4 grid gap-3">
                <CtaLink cta={cfg.conversion.primary} location="mobile_menu" />
              </div>
            </nav>
          </div>
        </details>
      </div>
    </header>
  );
}
