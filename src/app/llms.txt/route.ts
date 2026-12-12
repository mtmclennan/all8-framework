import { sitemapEntries } from "@/lib/seo/sitemap";
import { absoluteUrl, collection, moduleActive, site } from "@/lib/site";

export const dynamic = "force-static";

/**
 * Optional, experimental llms.txt (off unless seo.llmsTxt is true). It is not a
 * ranking factor and does not replace crawlable HTML; it is a plain index of
 * the site's main pages. Disabled sites get an empty 404-equivalent body.
 */
export function GET() {
  const cfg = site();
  if (!cfg.seo.llmsTxt) return new Response("", { status: 404 });
  const services = moduleActive("services", "services") ? collection("services") : [];
  const lines = [
    `# ${cfg.publicName}`,
    "",
    `> ${cfg.description}`,
    "",
    ...(services.length ? ["## Services", "", ...services.map((s) => `- [${s.name}](${absoluteUrl(`/services/${s.slug}`)}): ${s.intro}`), ""] : []),
    "## Pages",
    "",
    ...sitemapEntries().filter((e) => !e.path.startsWith("/services/")).map((e) => `- ${absoluteUrl(e.path)}`),
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
