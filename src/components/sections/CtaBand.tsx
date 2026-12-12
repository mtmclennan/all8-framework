import { CtaLink } from "@/components/conversion/CtaLink";
import { primaryPhone, site } from "@/lib/site";
import type { Cta } from "@/lib/site/schema";

export function CtaBand({ heading, body, cta, location }: { heading: string; body?: string; cta?: Cta; location: string }) {
  const cfg = site();
  const phone = primaryPhone();
  return (
    <section aria-labelledby={`${location}-cta`} className="on-dark section-y bg-[var(--color-surface-dark)] text-[var(--color-on-dark)]">
      <div className="container-site flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <h2 id={`${location}-cta`} className="text-2xl font-bold text-[var(--color-on-dark)] md:text-3xl">{heading}</h2>
          {body && <p className="mt-2 text-lg opacity-90">{body}</p>}
        </div>
        <div className="flex flex-wrap gap-3">
          <CtaLink cta={cta ?? cfg.conversion.primary} location={location} />
          {phone && <CtaLink cta={{ id: `${location}_call`, label: phone.display, href: `tel:${phone.e164}`, kind: "call" }} variant="secondary" location={location} />}
        </div>
      </div>
    </section>
  );
}
