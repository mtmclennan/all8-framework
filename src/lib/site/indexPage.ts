import "server-only";

import { notFound } from "next/navigation";

import type { CollectionName } from "@/lib/content/schemas";
import type { FeatureKey } from "@/lib/site/schema";

import { moduleActive } from "./index";

/** Index pages of inactive modules 404 (and are pruned from the export by postbuild). */
export function requireModule(feature: FeatureKey, coll: CollectionName) {
  if (!moduleActive(feature, coll)) notFound();
}
