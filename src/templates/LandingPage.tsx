import { DraftNotice } from "@/components/content/DraftNotice";
import { Picture } from "@/components/content/Picture";
import { QaList } from "@/components/content/QaList";
import { SiteLeadForm } from "@/components/forms/SiteLeadForm";
import { CardGrid } from "@/components/sections/CardGrid";
import { Section } from "@/components/sections/Section";
import { Testimonials } from "@/components/sections/Testimonials";
import { TrustSignals } from "@/components/sections/TrustSignals";
import { JsonLd } from "@/components/seo/JsonLd";
import type { LandingPage } from "@/lib/content/schemas";
import { graph, webPage } from "@/lib/schema/graph";
import { resolve, site } from "@/lib/site";

/**
 * Campaign landing page: one message, one form, proof beside it. The form
 * sits above the fold on desktop and immediately after the headline on
 * mobile. Indexing is off by default (seo.noindex) and configurable.
 */
export function LandingPageTemplate({ item: lp }: { item: LandingPage }) {
  const cfg = site();
  const path = `/lp/${lp.slug}`;
  const testimonials = resolve("testimonials", lp.proof.testimonials);
  const projects = resolve("projects", lp.proof.projects);
  return (
    <div data-page-event="view_landing_page" data-campaign-id={lp.campaignId} data-item-id={lp.slug} data-variant={lp.variant}>
      <DraftNotice status={lp.status} verification={lp.verification} />
      <section className="bg-[var(--color-surface-alt)]">
        <div className="container-site grid gap-10 py-10 lg:grid-cols-[1fr_1.1fr] lg:py-14">
          <div>
            <h1 className="text-3xl font-bold md:text-4xl">{lp.headline}</h1>
            <p className="mt-4 text-lg">{lp.problem}</p>
            <p className="mt-3 text-lg font-semibold">{lp.valueProposition}</p>
            <div className="mt-6"><TrustSignals /></div>
            {lp.heroImage && <Picture image={lp.heroImage} priority className="mt-6 hidden rounded-[var(--radius-card)] lg:block" sizes="34rem" />}
          </div>
          <div className="card">
            <h2 className="text-xl font-bold">{lp.form.submitLabel}</h2>
            <div className="mt-4">
              <SiteLeadForm formType={lp.form.formType} submitLabel={lp.form.submitLabel} defaultService={lp.targetService} campaign={{ campaignId: lp.campaignId, landingPage: lp.slug, variant: lp.variant, experimentId: lp.experiment?.id }} />
            </div>
          </div>
        </div>
      </section>
      <Section id="benefits" title="What you get"><CardGrid items={lp.benefits} columns={lp.benefits.length === 2 || lp.benefits.length === 4 ? 2 : 3} /></Section>
      {(testimonials.length > 0 || projects.length > 0) && (
        <Section id="proof" title="Proof" tone="alt">
          <Testimonials items={testimonials} />
          {projects.length > 0 && <div className="mt-6"><CardGrid items={projects.map((p) => ({ title: p.title, body: p.summary, href: `/projects/${p.slug}` }))} /></div>}
        </Section>
      )}
      {lp.faqs.length > 0 && <Section id="faq" title="Questions"><div className="max-w-3xl"><QaList items={lp.faqs} open /></div></Section>}
      <JsonLd data={graph([webPage(cfg, { path, name: lp.seo.title, description: lp.seo.description })])} />
    </div>
  );
}
