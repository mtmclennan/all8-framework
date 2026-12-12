import "server-only";

import { collection, moduleActive, pages } from "@/lib/site";
import { legalDoc } from "@/lib/site/legal";

export type SitemapEntry = { path: string; lastModified?: string };

/**
 * Every indexable URL, and only those. Noindex pages (landing pages by
 * default, thank-you, 404) and inactive modules are excluded. lastModified
 * comes from content dates, never from build time.
 */
export function sitemapEntries(): SitemapEntry[] {
  const out: SitemapEntry[] = [{ path: "/" }];
  if (pages().about && !pages().about?.seo.noindex) out.push({ path: "/about" });
  out.push({ path: "/contact" }, { path: "/request-a-quote" });
  if (legalDoc("privacy")) out.push({ path: "/privacy" });
  if (legalDoc("accessibility")) out.push({ path: "/accessibility" });

  const add = <T extends { slug: string; updatedOn: string; seo: { noindex: boolean } }>(prefix: string, items: T[]) => {
    const visible = items.filter((i) => !i.seo.noindex);
    if (!visible.length) return;
    out.push({ path: prefix, lastModified: visible.map((i) => i.updatedOn).sort().at(-1) });
    for (const i of visible) out.push({ path: `${prefix}/${i.slug}`, lastModified: i.updatedOn });
  };
  if (moduleActive("services", "services")) add("/services", collection("services"));
  if (moduleActive("industries", "industries")) add("/industries", collection("industries"));
  if (moduleActive("projects", "projects")) add("/projects", collection("projects"));
  if (moduleActive("locations", "locations")) add("/service-areas", collection("locations"));
  if (moduleActive("articles", "articles")) add("/resources", collection("articles"));
  if (moduleActive("faq", "faqs")) out.push({ path: "/faq" });
  if (moduleActive("landingPages", "landing-pages")) {
    for (const lp of collection("landing-pages").filter((l) => !l.seo.noindex)) out.push({ path: `/lp/${lp.slug}`, lastModified: lp.updatedOn });
  }
  return out;
}
