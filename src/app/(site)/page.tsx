import type { Metadata } from "next";
import type { ReactNode } from "react";

import { CtaLink } from "@/components/conversion/CtaLink";
import { QaList } from "@/components/content/QaList";
import { CardGrid } from "@/components/sections/CardGrid";
import { CtaBand } from "@/components/sections/CtaBand";
import { Hero } from "@/components/sections/Hero";
import { Section } from "@/components/sections/Section";
import { Steps } from "@/components/sections/Steps";
import { Testimonials } from "@/components/sections/Testimonials";
import { TrustSignals } from "@/components/sections/TrustSignals";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildMetadata } from "@/lib/seo/metadata";
import { faqPage, graph, webPage } from "@/lib/schema/graph";
import { collection, moduleActive, pages, primaryPhone, site } from "@/lib/site";

export function generateMetadata(): Metadata {
  return buildMetadata({ ...pages().home.seo, path: "/" });
}

const DEFAULT_ORDER = ["services", "problems", "proof", "projects", "industries", "reasons", "process", "testimonials", "faq", "coverage"] as const;
type Key = (typeof DEFAULT_ORDER)[number];

/**
 * Homepage. Sections render only when they have content, in the order set by
 * site.json → layout.homeSections (so two businesses can lead with different
 * evidence). Backgrounds alternate automatically.
 */
export default function HomePage() {
  const cfg = site();
  const home = pages().home;
  const phone = primaryPhone();
  const services = moduleActive("services", "services") ? collection("services").sort((a, b) => a.order - b.order) : [];
  const projects = moduleActive("projects", "projects") ? collection("projects").sort((a, b) => b.publishedOn.localeCompare(a.publishedOn)).slice(0, 3) : [];
  const industries = moduleActive("industries", "industries") ? collection("industries") : [];
  const testimonials = collection("testimonials").slice(0, 2);
  const faqs = moduleActive("faq", "faqs") ? collection("faqs").sort((a, b) => a.order - b.order).slice(0, 5) : [];

  const blocks: Record<Key, { title: string; node: ReactNode } | null> = {
    services: services.length ? { title: "Services", node: <CardGrid items={services.map((s) => ({ title: s.name, body: s.intro, href: `/services/${s.slug}` }))} /> } : null,
    problems: home.problems.length ? { title: "What we can help with", node: <CardGrid items={home.problems} /> } : null,
    proof: cfg.credentials.length ? { title: "Credentials", node: <TrustSignals /> } : null,
    projects: projects.length ? { title: "Recent projects", node: <CardGrid items={projects.map((p) => ({ title: p.title, body: p.summary, href: `/projects/${p.slug}` }))} /> } : null,
    industries: industries.length ? { title: "Industries we serve", node: <CardGrid items={industries.map((i) => ({ title: i.name, body: i.intro, href: `/industries/${i.slug}` }))} /> } : null,
    reasons: home.reasons.length ? { title: `Why ${cfg.publicName}`, node: <CardGrid items={home.reasons} /> } : null,
    process: home.process.length ? { title: "How it works", node: <Steps steps={home.process} /> } : null,
    testimonials: testimonials.length ? { title: "What customers say", node: <Testimonials items={testimonials} /> } : null,
    faq: faqs.length ? { title: "Common questions", node: <QaList items={faqs} /> } : null,
    coverage: cfg.serviceArea ? { title: "Where we work", node: <p className="max-w-2xl text-lg">{cfg.serviceArea.value.summary}</p> } : null,
  };
  const order = (cfg.layout.homeSections ?? DEFAULT_ORDER).filter((k) => blocks[k]);

  return (
    <>
      <Hero
        title={home.h1}
        lede={home.lede}
        image={home.heroImage}
        actions={
          <>
            <CtaLink cta={cfg.conversion.primary} location="hero" />
            {phone && <CtaLink cta={{ id: "hero_call", label: `${cfg.conversion.phoneCtaLabel} ${phone.display}`, href: `tel:${phone.e164}`, kind: "call" }} variant="secondary" location="hero" />}
          </>
        }
      >
        {!order.includes("proof") && <TrustSignals />}
      </Hero>
      {order.map((k, i) => (
        <Section key={k} id={k} title={blocks[k]!.title} tone={i % 2 ? "alt" : "default"}>
          {blocks[k]!.node}
        </Section>
      ))}
      <CtaBand heading={home.finalCta.heading} body={home.finalCta.body} location="home_final" />
      <JsonLd data={graph([webPage(cfg, { path: "/", name: home.seo.title, description: home.seo.description }), faqPage(cfg, faqs, "/")])} />
    </>
  );
}
