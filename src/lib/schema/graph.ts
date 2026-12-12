import type { Article, Qa, Service } from "../content/schemas.ts";
import type { SiteConfig } from "../site/schema.ts";

/**
 * JSON-LD entity builders. Pure functions (no Next.js imports) so they are
 * unit-tested directly. Every entity uses a stable @id derived from the
 * canonical URL so pages reference the same business entity.
 *
 * Rules: only data that is visible on the page and present in validated
 * config; no ratings, reviews, prices or locations that the business has not
 * confirmed. Valid Schema.org ≠ eligibility for Google rich results.
 */
type Node = Record<string, unknown>;

export const ids = (origin: string) => ({
  org: `${origin}/#organization`,
  website: `${origin}/#website`,
  page: (url: string) => `${url}#webpage`,
  breadcrumb: (url: string) => `${url}#breadcrumb`,
  service: (url: string) => `${url}#service`,
  article: (url: string) => `${url}#article`,
});

const abs = (origin: string, p: string) => new URL(p, origin).toString();

export function organization(cfg: SiteConfig): Node {
  const o = cfg.canonicalOrigin;
  const phone = cfg.contact.phones.value.find((p) => p.primary) ?? cfg.contact.phones.value[0];
  const email = cfg.contact.emails.value.find((e) => e.primary) ?? cfg.contact.emails.value[0];
  const publicAddresses = cfg.contact.addresses.value.filter((a) => a.public);
  const node: Node = {
    "@type": cfg.schemaType === "Organization" ? "Organization" : [cfg.schemaType],
    "@id": ids(o).org,
    name: cfg.publicName,
    legalName: cfg.legalName.value,
    url: abs(o, "/"),
    description: cfg.description,
    logo: { "@type": "ImageObject", url: abs(o, cfg.brand.logo.src) },
    image: abs(o, cfg.brand.defaultOgImage),
  };
  if (phone) node.telephone = phone.e164;
  if (email) node.email = email.address;
  if (publicAddresses[0]) {
    const a = publicAddresses[0];
    node.address = { "@type": "PostalAddress", streetAddress: a.streetAddress, addressLocality: a.addressLocality, addressRegion: a.addressRegion, postalCode: a.postalCode, addressCountry: a.addressCountry };
    if (a.geo) node.geo = { "@type": "GeoCoordinates", latitude: a.geo.latitude, longitude: a.geo.longitude };
  }
  if (cfg.serviceArea) node.areaServed = cfg.serviceArea.value.regions.map((r) => ({ "@type": r.type, name: r.name }));
  if (cfg.contact.hours) {
    node.openingHoursSpecification = cfg.contact.hours.value.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: h.dayOfWeek, opens: h.opens, closes: h.closes }));
  }
  const sameAs = [...(cfg.sameAs?.value ?? []), ...(cfg.googleBusinessProfileUrl ? [cfg.googleBusinessProfileUrl.value] : [])];
  if (sameAs.length) node.sameAs = sameAs;
  if (cfg.foundingYear) node.foundingDate = String(cfg.foundingYear.value);
  return node;
}

export function website(cfg: SiteConfig): Node {
  return { "@type": "WebSite", "@id": ids(cfg.canonicalOrigin).website, url: abs(cfg.canonicalOrigin, "/"), name: cfg.publicName, inLanguage: cfg.locale, publisher: { "@id": ids(cfg.canonicalOrigin).org } };
}

export type Crumb = { name: string; path: string };

export function breadcrumbs(cfg: SiteConfig, crumbs: Crumb[]): Node {
  const url = abs(cfg.canonicalOrigin, crumbs.at(-1)?.path ?? "/");
  return {
    "@type": "BreadcrumbList",
    "@id": ids(cfg.canonicalOrigin).breadcrumb(url),
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(cfg.canonicalOrigin, c.path) })),
  };
}

export function webPage(cfg: SiteConfig, p: { path: string; name: string; description: string; type?: string; hasBreadcrumb?: boolean; about?: string }): Node {
  const url = abs(cfg.canonicalOrigin, p.path);
  const i = ids(cfg.canonicalOrigin);
  return {
    "@type": p.type ?? "WebPage",
    "@id": i.page(url),
    url,
    name: p.name,
    description: p.description,
    inLanguage: cfg.locale,
    isPartOf: { "@id": i.website },
    ...(p.hasBreadcrumb ? { breadcrumb: { "@id": i.breadcrumb(url) } } : {}),
    ...(p.about ? { about: { "@id": p.about } } : {}),
  };
}

export function service(cfg: SiteConfig, s: Service, path: string): Node {
  const url = abs(cfg.canonicalOrigin, path);
  const node: Node = {
    "@type": "Service",
    "@id": ids(cfg.canonicalOrigin).service(url),
    name: s.name,
    serviceType: s.category ?? s.name,
    description: s.intro,
    url,
    provider: { "@id": ids(cfg.canonicalOrigin).org },
  };
  if (cfg.serviceArea) node.areaServed = cfg.serviceArea.value.regions.map((r) => ({ "@type": r.type, name: r.name }));
  if (s.heroImage) node.image = abs(cfg.canonicalOrigin, s.heroImage.src);
  return node;
}

export function article(cfg: SiteConfig, a: Article, path: string, authorName?: string): Node {
  const url = abs(cfg.canonicalOrigin, path);
  return {
    "@type": "BlogPosting",
    "@id": ids(cfg.canonicalOrigin).article(url),
    headline: a.title,
    description: a.excerpt,
    datePublished: a.publishedOn,
    dateModified: a.updatedOn,
    mainEntityOfPage: { "@id": ids(cfg.canonicalOrigin).page(url) },
    publisher: { "@id": ids(cfg.canonicalOrigin).org },
    author: authorName ? { "@type": "Person", name: authorName } : { "@id": ids(cfg.canonicalOrigin).org },
    ...(a.heroImage ? { image: abs(cfg.canonicalOrigin, a.heroImage.src) } : {}),
  };
}

/** Only emitted when the site opts in (seo.faqStructuredData) and the Q&As are visible on the page. */
export function faqPage(cfg: SiteConfig, qas: Qa[], path: string): Node | undefined {
  if (!cfg.seo.faqStructuredData || qas.length === 0) return undefined;
  const url = abs(cfg.canonicalOrigin, path);
  return {
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    mainEntity: qas.map((q) => ({ "@type": "Question", name: q.question, acceptedAnswer: { "@type": "Answer", text: q.answer } })),
  };
}

export function graph(nodes: Array<Node | undefined>): Node {
  return { "@context": "https://schema.org", "@graph": nodes.filter(Boolean) };
}
