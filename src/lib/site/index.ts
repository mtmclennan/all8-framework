import "server-only";

import fs from "node:fs";
import path from "node:path";

import { deploymentEnv, featureEnabled, repositoryProvider } from "@/lib/content/repository";
import type { CollectionItem, CollectionName } from "@/lib/content/schemas";
import type { FeatureKey, SiteConfig } from "@/lib/site/schema";

/**
 * Single entry point templates use to read site data. Swap the provider here
 * to move a customer to a CMS; nothing else changes.
 */
export function content() {
  return repositoryProvider();
}

export const site = (): SiteConfig => content().site();
export const pages = () => content().pages();
export const env = deploymentEnv;
export const isProduction = () => deploymentEnv() === "production";

export function collection<C extends CollectionName>(c: C): CollectionItem<C>[] {
  return content().all(c);
}

type Keyed = { slug?: string; id?: string };
const keyOf = (i: Keyed) => i.slug ?? i.id ?? "";

/** Resolve references, silently dropping any that are not visible in this environment. */
export function resolve<C extends CollectionName>(c: C, refs: readonly string[] | undefined): CollectionItem<C>[] {
  if (!refs?.length) return [];
  const all = collection(c) as Array<CollectionItem<C> & Keyed>;
  return refs.map((r) => all.find((i) => keyOf(i) === r)).filter((x): x is CollectionItem<C> & Keyed => Boolean(x));
}

export function find<C extends CollectionName>(c: C, key: string): CollectionItem<C> | undefined {
  return (collection(c) as Array<CollectionItem<C> & Keyed>).find((i) => keyOf(i) === key);
}

/**
 * A module renders (routes, nav links, sitemap entries) only when it is
 * enabled AND has visible content. Empty sections are never generated.
 */
export function moduleActive(feature: FeatureKey, coll?: CollectionName): boolean {
  if (!featureEnabled(site(), feature)) return false;
  return coll ? collection(coll).length > 0 : true;
}

export const MODULE_ROUTES: Array<{ prefix: string; feature: FeatureKey; coll: CollectionName }> = [
  { prefix: "/services", feature: "services", coll: "services" },
  { prefix: "/industries", feature: "industries", coll: "industries" },
  { prefix: "/projects", feature: "projects", coll: "projects" },
  { prefix: "/service-areas", feature: "locations", coll: "locations" },
  { prefix: "/resources", feature: "articles", coll: "articles" },
  { prefix: "/faq", feature: "faq", coll: "faqs" },
  { prefix: "/lp", feature: "landingPages", coll: "landing-pages" },
];

/** Hide navigation links that point at inactive modules. */
export function linkActive(href: string): boolean {
  if (!href.startsWith("/")) return true;
  const m = MODULE_ROUTES.find((r) => href === r.prefix || href.startsWith(`${r.prefix}/`));
  if (m) return moduleActive(m.feature, m.coll);
  if (href === "/about") return Boolean(pages().about);
  return true;
}

export function primaryPhone() {
  const phones = site().contact.phones.value;
  return phones.find((p) => p.primary) ?? phones[0];
}

export function primaryEmail() {
  const emails = site().contact.emails.value;
  return emails.find((e) => e.primary) ?? emails[0];
}

export function absoluteUrl(path = "/") {
  return new URL(path, site().canonicalOrigin).toString();
}

export function ctaById(id: string | undefined) {
  const c = site().conversion;
  return id && c.secondary && id === c.secondary.id ? c.secondary : c.primary;
}

/** Site-wide FAQ entries tagged with a topic (e.g. a service slug). */
export function faqsFor(topic: string) {
  return collection("faqs")
    .filter((f) => f.topics.includes(topic))
    .sort((a, b) => a.order - b.order)
    .map((f) => ({ question: f.question, answer: f.answer }));
}

/** A consent notice is needed when any non-essential category is configured. */
export function consentNeeded(cfg: SiteConfig = site()): boolean {
  return Boolean(cfg.analytics.gtmContainerId) || Object.keys(cfg.analytics.ads).length > 0 || cfg.analytics.attributionStorageDays > 0;
}

/**
 * The GTM container this build may load: production → site.json container;
 * preview → only a separate test container from deploy.json; otherwise none.
 */
export function tagContainer(): string | undefined {
  const cfg = site();
  if (isProduction()) return cfg.analytics.gtmContainerId;
  if (deploymentEnv() !== "preview") return undefined;
  try {
    const file = path.join(process.cwd(), "sites", cfg.id, "deploy.json");
    const d = JSON.parse(fs.readFileSync(file, "utf8")) as { preview?: { gtmContainerId?: string } };
    return d.preview?.gtmContainerId;
  } catch {
    return undefined;
  }
}
