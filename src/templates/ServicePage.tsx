import type { ReactNode } from "react";
import { Check, MapPin } from "@/components/icons";

import { CtaLink } from "@/components/conversion/CtaLink";
import { DraftNotice } from "@/components/content/DraftNotice";
import { Picture } from "@/components/content/Picture";
import { QaList } from "@/components/content/QaList";
import { SiteLeadForm } from "@/components/forms/SiteLeadForm";
import { BulletList } from "@/components/sections/BulletList";
import { CardGrid } from "@/components/sections/CardGrid";
import { CtaBand } from "@/components/sections/CtaBand";
import { Hero } from "@/components/sections/Hero";
import { Section } from "@/components/sections/Section";
import { Steps } from "@/components/sections/Steps";
import { Testimonials } from "@/components/sections/Testimonials";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { JsonLd } from "@/components/seo/JsonLd";
import type { Service } from "@/lib/content/schemas";
import { breadcrumbs, faqPage, graph, ids, service as serviceNode, webPage } from "@/lib/schema/graph";
import { ctaById, faqsFor, primaryPhone, resolve, site } from "@/lib/site";

type SectionKey = NonNullable<Service["sections"]>[number];
const DEFAULT_ORDER: SectionKey[] = ["summary", "problems", "capabilities", "scope", "applications", "photos", "process", "qualifications", "outcomes", "projects", "testimonials", "cost", "coverage", "faq", "request", "related"];

/**
 * Organic service page engine.
 *
 * First screen: the direct answer (what, for whom, where), "right for you if"
 * statements, service area and two contextual actions. Below it, modular
 * sections render only when their content exists, in the default order or the
 * page's own `sections` order. The quote form sits on the page (anchor
 * #request) so mobile visitors convert without leaving.
 */
export function ServicePage({ s }: { s: Service }) {
  const cfg = site();
  const path = `/services/${s.slug}`;
  const base = ctaById(s.ctaId);
  const hasForm = (s.sections ?? DEFAULT_ORDER).includes("request");
  const cta = { ...base, label: s.ctaLabel ?? base.label, ...(hasForm && base.kind === "quote" ? { href: "#request" } : {}) };
  const phone = primaryPhone();
  const crumbs = [{ name: "Home", path: "/" }, { name: "Services", path: "/services" }, { name: s.name, path }];
  const related = resolve("services", s.related);
  const industries = resolve("industries", s.industries);
  const locations = resolve("locations", s.locations);
  const projects = resolve("projects", s.projects);
  const testimonials = resolve("testimonials", s.testimonials);
  const faqs = [...s.faqs, ...faqsFor(s.slug)];
  const url = new URL(path, cfg.canonicalOrigin).toString();
  const lower = s.name.toLowerCase();

  const blocks: Record<SectionKey, { title?: string; node: ReactNode } | null> = {
    summary: s.summary ? { node: <p className="max-w-3xl text-lg">{s.summary}</p> } : null,
    problems: s.problems.length ? { title: "Problems this solves", node: <CardGrid items={s.problems} /> } : null,
    capabilities: s.capabilities.length ? { title: "What we do", node: <CardGrid items={s.capabilities} /> } : null,
    scope: s.included.length || s.notIncluded.length
      ? {
          title: "What's included",
          node: (
            <>
              <BulletList items={s.included} />
              {s.notIncluded.length > 0 && (
                <>
                  <h3 className="mt-8 text-lg font-bold">Not included</h3>
                  <div className="mt-3"><BulletList items={s.notIncluded} kind="minus" /></div>
                </>
              )}
            </>
          ),
        }
      : null,
    applications: s.applications.length || s.methods.length ? { title: "Typical applications", node: <BulletList items={[...s.applications, ...s.methods]} kind="plain" /> } : null,
    photos: s.gallery.length
      ? {
          title: "On the job",
          node: (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {s.gallery.map((g) => (
                <li key={g.src}>
                  <figure>
                    <Picture image={g} sizes="(min-width: 64rem) 24rem, (min-width: 40rem) 50vw, 100vw" className="rounded-[var(--radius-card)]" />
                    {g.caption && <figcaption className="help mt-2">{g.caption}</figcaption>}
                  </figure>
                </li>
              ))}
            </ul>
          ),
        }
      : null,
    process: s.process.length ? { title: "How it works", node: <Steps steps={s.process} /> } : null,
    qualifications: s.qualifications.length ? { title: "Safety and qualifications", node: <BulletList items={s.qualifications.map((q) => q.text)} /> } : null,
    outcomes: s.outcomes.length ? { title: "What you get", node: <BulletList items={s.outcomes} /> } : null,
    projects: projects.length ? { title: "Related projects", node: <CardGrid items={projects.map((p) => ({ title: p.title, body: p.summary, href: `/projects/${p.slug}` }))} /> } : null,
    testimonials: testimonials.length ? { title: "What customers say", node: <Testimonials items={testimonials} /> } : null,
    cost: s.costFactors.length || s.durationFactors.length
      ? {
          title: "What affects cost and timing",
          node: (
            <div className="grid gap-8 md:grid-cols-2">
              {s.costFactors.length > 0 && <div><h3 className="text-lg font-bold">Cost</h3><div className="mt-3"><BulletList items={s.costFactors} kind="plain" /></div></div>}
              {s.durationFactors.length > 0 && <div><h3 className="text-lg font-bold">Timing</h3><div className="mt-3"><BulletList items={s.durationFactors} kind="plain" /></div></div>}
            </div>
          ),
        }
      : null,
    coverage: industries.length || locations.length
      ? { title: "Industries and areas", node: <CardGrid items={[...industries.map((i) => ({ title: i.name, body: i.intro, href: `/industries/${i.slug}` })), ...locations.map((l) => ({ title: l.name, body: l.intro, href: `/service-areas/${l.slug}` }))]} /> }
      : null,
    faq: faqs.length ? { title: `Questions about ${lower}`, node: <QaList items={faqs} /> } : null,
    request: {
      title: s.ctaLabel ?? `Request a quote for ${lower}`,
      node: (
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            {s.quoteChecklist.length > 0 && (
              <>
                <p className="font-semibold">Helpful to include:</p>
                <div className="mt-3"><BulletList items={s.quoteChecklist} kind="plain" /></div>
              </>
            )}
            {phone && <p className="mt-6">Prefer to talk? Call <a className="font-semibold underline" href={`tel:${phone.e164}`} data-track="click_phone" data-cta-id="service_form_phone" data-cta-location="service_request">{phone.display}</a>.</p>}
          </div>
          <SiteLeadForm formType="quote" defaultService={s.slug} submitLabel={s.ctaLabel} />
        </div>
      ),
    },
    related: related.length ? { title: "Related services", node: <CardGrid items={related.map((r) => ({ title: r.name, body: r.intro, href: `/services/${r.slug}` }))} /> } : null,
  };
  const order = (s.sections ?? DEFAULT_ORDER).filter((k) => blocks[k]);

  const atAGlance = (s.fit.length > 0 || cfg.serviceArea) && (
    <div className="card">
      {s.fit.length > 0 && (
        <>
          <p className="font-bold">Right for you if</p>
          <ul className="mt-3 grid gap-2">
            {s.fit.map((f) => (
              <li key={f} className="flex gap-2"><Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-[var(--color-brand)]" />{f}</li>
            ))}
          </ul>
        </>
      )}
      {cfg.serviceArea && (
        <p className={`flex gap-2 text-sm ${s.fit.length ? "mt-4 border-t border-[var(--color-border)] pt-4" : ""}`}>
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--color-brand)]" />
          <span><span className="font-semibold">Service area:</span> {cfg.serviceArea.value.summary}</span>
        </p>
      )}
    </div>
  );

  return (
    <article data-page-event="view_service" data-item-id={s.slug}>
      <Breadcrumbs crumbs={crumbs} />
      <DraftNotice status={s.status} verification={s.verification} />
      <Hero
        eyebrow={s.category}
        title={s.h1}
        lede={s.intro}
        image={s.heroImage}
        aside={s.heroImage ? undefined : atAGlance || undefined}
        actions={
          <>
            <CtaLink cta={cta} location="service_hero" />
            {phone && <CtaLink cta={{ id: "service_call", label: `${cfg.conversion.phoneCtaLabel} ${phone.display}`, href: `tel:${phone.e164}`, kind: "call" }} variant="secondary" location="service_hero" />}
          </>
        }
      >
        {s.heroImage && atAGlance}
      </Hero>
      {order.map((k, i) => (
        <Section key={k} id={k} title={blocks[k]!.title} tone={i % 2 ? "alt" : "default"} stickyCta={k === "request" ? (s.ctaLabel ?? "Request a quote") : undefined}>
          {blocks[k]!.node}
        </Section>
      ))}
      <CtaBand heading={`Talk to ${cfg.publicName} about ${lower}`} cta={cta} location="service_final" />
      <JsonLd
        data={graph([
          webPage(cfg, { path, name: s.seo.title, description: s.seo.description, hasBreadcrumb: true, about: ids(cfg.canonicalOrigin).service(url) }),
          serviceNode(cfg, s, path),
          breadcrumbs(cfg, crumbs),
          faqPage(cfg, faqs, path),
        ])}
      />
    </article>
  );
}
