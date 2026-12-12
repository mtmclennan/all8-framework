import "server-only";

import type { CollectionName } from "@/lib/content/schemas";
import type { FeatureKey } from "@/lib/site/schema";

import { collection, moduleActive } from "./index";

/**
 * Static export needs at least one param per dynamic route. When a module is
 * off or empty we emit a single sentinel param whose page calls notFound();
 * postbuild removes the sentinel output and the sitemap never lists it.
 */
export const SENTINEL = "__inactive__";

export function staticParams(feature: FeatureKey, coll: CollectionName): Array<{ slug: string }> {
  const items = moduleActive(feature, coll) ? (collection(coll) as Array<{ slug?: string }>).map((i) => i.slug).filter((s): s is string => Boolean(s)) : [];
  return items.length ? items.map((slug) => ({ slug })) : [{ slug: SENTINEL }];
}
