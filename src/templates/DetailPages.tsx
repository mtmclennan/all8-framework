import { DraftNotice } from "@/components/content/DraftNotice";
import { Picture } from "@/components/content/Picture";
import { Prose } from "@/components/content/Prose";
import { QaList } from "@/components/content/QaList";
import { BulletList } from "@/components/sections/BulletList";
import { CardGrid } from "@/components/sections/CardGrid";
import { CtaBand } from "@/components/sections/CtaBand";
import { Section } from "@/components/sections/Section";
import { Testimonials } from "@/components/sections/Testimonials";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { JsonLd } from "@/components/seo/JsonLd";
import type { Article, Industry, Location, Project } from "@/lib/content/schemas";
import { article as articleNode, breadcrumbs, faqPage, graph, webPage, type Crumb } from "@/lib/schema/graph";
import { find, resolve, site } from "@/lib/site";

function Header({ crumbs, h1, intro, status, verification, eyebrow }: { crumbs: Crumb[]; h1: string; intro: string; status: string; verification: Industry["verification"]; eyebrow?: string }) {
  return (
    <>
      <Breadcrumbs crumbs={crumbs} />
      <DraftNotice status={status} verification={verification} />
      <div className="container-site pt-6">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1 text-3xl font-bold md:text-4xl">{h1}</h1>
        <p className="mt-4 max-w-3xl text-lg text-[var(--color-ink-muted)]">{intro}</p>
      </div>
    </>
  );
}

const serviceCards = (refs: string[]) => resolve("services", refs).map((s) => ({ title: s.name, body: s.intro, href: `/services/${s.slug}` }));
const projectCards = (refs: string[]) => resolve("projects", refs).map((p) => ({ title: p.title, body: p.summary, href: `/projects/${p.slug}` }));

export function IndustryPage({ item: i }: { item: Industry }) {
  const cfg = site();
  const path = `/industries/${i.slug}`;
  const crumbs = [{ name: "Home", path: "/" }, { name: "Industries", path: "/industries" }, { name: i.name, path }];
  return (
    <article>
      <Header crumbs={crumbs} h1={i.h1} intro={i.intro} status={i.status} verification={i.verification} eyebrow="Industry" />
      {i.challenges.length > 0 && <Section id="challenges" title="Common challenges"><CardGrid items={i.challenges} /></Section>}
      {i.services.length > 0 && <Section id="services" title="Relevant services" tone="alt"><CardGrid items={serviceCards(i.services)} /></Section>}
      {i.projects.length > 0 && <Section id="projects" title="Projects"><CardGrid items={projectCards(i.projects)} /></Section>}
      {i.faqs.length > 0 && <Section id="faq" title="Questions" tone="alt"><QaList items={i.faqs} /></Section>}
      <CtaBand heading={`Working in ${i.name.toLowerCase()}?`} body="Tell us about the job." location="industry_final" />
      <JsonLd data={graph([webPage(cfg, { path, name: i.seo.title, description: i.seo.description, hasBreadcrumb: true }), breadcrumbs(cfg, crumbs), faqPage(cfg, i.faqs, path)])} />
    </article>
  );
}

export function LocationPage({ item: l }: { item: Location }) {
  const cfg = site();
  const path = `/service-areas/${l.slug}`;
  const crumbs = [{ name: "Home", path: "/" }, { name: "Service areas", path: "/service-areas" }, { name: l.name, path }];
  return (
    <article>
      <Header crumbs={crumbs} h1={l.h1} intro={l.intro} status={l.status} verification={l.verification} eyebrow="Service area" />
      <Section id="local"><Prose markdown={l.localDetails} className="max-w-3xl" /></Section>
      {l.services.length > 0 && <Section id="services" title={`Services in ${l.name}`} tone="alt"><CardGrid items={serviceCards(l.services)} /></Section>}
      {l.projects.length > 0 && <Section id="projects" title={`Projects in ${l.name}`}><CardGrid items={projectCards(l.projects)} /></Section>}
      {l.faqs.length > 0 && <Section id="faq" title="Questions" tone="alt"><QaList items={l.faqs} /></Section>}
      <CtaBand heading={`Need help in ${l.name}?`} location="location_final" />
      <JsonLd data={graph([webPage(cfg, { path, name: l.seo.title, description: l.seo.description, hasBreadcrumb: true }), breadcrumbs(cfg, crumbs), faqPage(cfg, l.faqs, path)])} />
    </article>
  );
}

export function ProjectPage({ item: p }: { item: Project }) {
  const cfg = site();
  const path = `/projects/${p.slug}`;
  const crumbs = [{ name: "Home", path: "/" }, { name: "Projects", path: "/projects" }, { name: p.title, path }];
  const industry = p.industry ? find("industries", p.industry) : undefined;
  const testimonial = p.testimonial ? resolve("testimonials", [p.testimonial]) : [];
  const facts = [industry && `Industry: ${industry.name}`, p.locationDisclosed && `Location: ${p.locationDisclosed}`, p.completedOn && `Completed: ${p.completedOn}`].filter(Boolean) as string[];
  return (
    <article>
      <Header crumbs={crumbs} h1={p.title} intro={p.summary} status={p.status} verification={p.verification} eyebrow="Project" />
      {facts.length > 0 && <div className="container-site mt-4"><BulletList items={facts} kind="plain" /></div>}
      {p.images[0] && <div className="container-site mt-8"><Picture image={p.images[0]} priority className="rounded-[var(--radius-card)]" /></div>}
      <Section id="challenge" title="The challenge"><p className="max-w-3xl text-lg">{p.challenge}</p>{p.requirements.length > 0 && <div className="mt-6"><BulletList items={p.requirements} kind="plain" /></div>}</Section>
      <Section id="work" title="Work performed" tone="alt"><BulletList items={p.workPerformed} /></Section>
      {(p.equipment.length > 0 || p.constraints.length > 0) && (
        <Section id="conditions" title="Equipment and constraints">
          <div className="grid gap-8 md:grid-cols-2">
            {p.equipment.length > 0 && <div><h3 className="text-lg font-bold">Equipment</h3><div className="mt-3"><BulletList items={p.equipment} kind="plain" /></div></div>}
            {p.constraints.length > 0 && <div><h3 className="text-lg font-bold">Constraints</h3><div className="mt-3"><BulletList items={p.constraints} kind="plain" /></div></div>}
          </div>
        </Section>
      )}
      <Section id="outcome" title="Outcome" tone="alt"><p className="max-w-3xl text-lg">{p.outcome}</p></Section>
      {p.images.length > 1 && (
        <Section id="photos" title="Photos">
          <ul className="grid gap-4 sm:grid-cols-2">{p.images.slice(1).map((im) => <li key={im.src}><Picture image={im} sizes="(min-width: 48rem) 36rem, 100vw" className="rounded-[var(--radius-card)]" /></li>)}</ul>
        </Section>
      )}
      {testimonial.length > 0 && <Section id="testimonial" title="What the customer said"><Testimonials items={testimonial} /></Section>}
      {p.services.length > 0 && <Section id="services" title="Services used" tone="alt"><CardGrid items={serviceCards(p.services)} /></Section>}
      <CtaBand heading="Have a similar project?" location="project_final" />
      <JsonLd data={graph([webPage(cfg, { path, name: p.seo.title, description: p.seo.description, hasBreadcrumb: true }), breadcrumbs(cfg, crumbs)])} />
    </article>
  );
}

export function ArticlePage({ item: a }: { item: Article }) {
  const cfg = site();
  const path = `/resources/${a.slug}`;
  const crumbs = [{ name: "Home", path: "/" }, { name: "Resources", path: "/resources" }, { name: a.title, path }];
  const author = a.author ? find("team", a.author) : undefined;
  return (
    <article>
      <Breadcrumbs crumbs={crumbs} />
      <DraftNotice status={a.status} verification={a.verification} />
      <div className="container-site max-w-3xl pt-6">
        <h1 className="text-3xl font-bold md:text-4xl">{a.title}</h1>
        <p className="mt-3 text-sm text-[var(--color-ink-muted)]">
          {author ? `${author.name}, ${author.role} · ` : ""}Published <time dateTime={a.publishedOn}>{a.publishedOn}</time>
          {a.updatedOn !== a.publishedOn && <> · Updated <time dateTime={a.updatedOn}>{a.updatedOn}</time></>}
        </p>
        <p className="mt-4 text-lg text-[var(--color-ink-muted)]">{a.excerpt}</p>
        {a.heroImage && <Picture image={a.heroImage} priority className="mt-8 rounded-[var(--radius-card)]" />}
        <Prose markdown={a.body} className="mt-8" />
      </div>
      {a.faqs.length > 0 && <Section id="faq" title="Questions"><div className="max-w-3xl"><QaList items={a.faqs} /></div></Section>}
      {a.relatedServices.length > 0 && <Section id="related" title="Related services" tone="alt"><CardGrid items={serviceCards(a.relatedServices)} /></Section>}
      <CtaBand heading="Planning a project?" location="article_final" />
      <JsonLd data={graph([webPage(cfg, { path, name: a.seo.title, description: a.seo.description, hasBreadcrumb: true }), articleNode(cfg, a, path, author?.name), breadcrumbs(cfg, crumbs), faqPage(cfg, a.faqs, path)])} />
    </article>
  );
}

