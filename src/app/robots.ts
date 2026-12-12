import type { MetadataRoute } from "next";

import { robotsRules } from "@/lib/seo/robots";
import { absoluteUrl, isProduction, site } from "@/lib/site";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const cfg = site();
  const production = isProduction();
  return {
    rules: robotsRules({ production, allowAiSearch: cfg.seo.aiCrawlers.allowSearch, allowAiTraining: cfg.seo.aiCrawlers.allowTraining }),
    ...(production ? { sitemap: absoluteUrl("/sitemap.xml") } : {}),
  };
}
