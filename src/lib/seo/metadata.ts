import type { Metadata } from "next";

import { absoluteUrl, isProduction, site } from "@/lib/site";
import { ogImageFor } from "@/lib/site/media";

type PageSeo = {
  title: string;
  description: string;
  path: string;
  ogImage?: string;
  noindex?: boolean;
  canonicalPath?: string;
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
};

/**
 * Builds complete, consistent metadata for one page. Non-production builds
 * are always noindex; production pages are noindex only when asked.
 */
export function buildMetadata(p: PageSeo): Metadata {
  const cfg = site();
  const canonical = absoluteUrl(p.canonicalPath ?? p.path);
  const fullTitle = cfg.seo.titleTemplate.replace("%s", p.title);
  // Explicit image → generated per-page PNG → generated default PNG → configured default.
  const image = absoluteUrl(p.ogImage ?? ogImageFor(p.canonicalPath ?? p.path) ?? cfg.brand.defaultOgImage);
  const index = isProduction() && !p.noindex;

  return {
    title: { absolute: fullTitle },
    description: p.description,
    alternates: { canonical },
    robots: index ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      type: p.type ?? "website",
      url: canonical,
      siteName: cfg.publicName,
      locale: cfg.locale.replace("-", "_"),
      title: p.title,
      description: p.description,
      images: [{ url: image, width: 1200, height: 630, alt: p.title }],
      ...(p.type === "article" ? { publishedTime: p.publishedTime, modifiedTime: p.modifiedTime } : {}),
    },
    twitter: { card: "summary_large_image", title: p.title, description: p.description, images: [image] },
  };
}

/** Trim generated descriptions to a search-snippet-friendly length at a word boundary. */
export function clip(text: string, max = 160): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
