import type { MetadataRoute } from "next";

import { sitemapEntries } from "@/lib/seo/sitemap";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries().map((e) => ({ url: absoluteUrl(e.path), ...(e.lastModified ? { lastModified: e.lastModified } : {}) }));
}
