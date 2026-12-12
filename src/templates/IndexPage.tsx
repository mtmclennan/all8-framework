import { CardGrid, type CardItem } from "@/components/sections/CardGrid";
import { CtaBand } from "@/components/sections/CtaBand";
import { Section } from "@/components/sections/Section";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph, webPage } from "@/lib/schema/graph";
import { site } from "@/lib/site";

/** Overview page for a collection (services, industries, projects…). */
export function IndexPage({ path, h1, intro, items, description }: { path: string; h1: string; intro: string; description: string; items: CardItem[] }) {
  const cfg = site();
  const crumbs = [{ name: "Home", path: "/" }, { name: h1, path }];
  return (
    <>
      <Breadcrumbs crumbs={crumbs} />
      <div className="container-site pt-6">
        <h1 className="text-3xl font-bold md:text-4xl">{h1}</h1>
        <p className="mt-3 max-w-3xl text-lg text-[var(--color-ink-muted)]">{intro}</p>
      </div>
      <Section>
        <CardGrid items={items} headingLevel={2} />
      </Section>
      <CtaBand heading="Not sure which one you need?" body="Tell us about the job and we'll point you in the right direction." location={`${path.slice(1)}_index`} />
      <JsonLd data={graph([webPage(cfg, { path, name: h1, description, type: "CollectionPage", hasBreadcrumb: true }), breadcrumbs(cfg, crumbs)])} />
    </>
  );
}
