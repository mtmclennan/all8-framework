import fs from "node:fs";
import path from "node:path";

import { z } from "zod";

import { SiteConfigSchema, type SiteConfig, type FeatureKey } from "../site/schema.ts";
import { CollectionSchemas, PageCopySchema, type CollectionItem, type CollectionName, type PageCopy } from "./schemas.ts";

/**
 * Repository content provider: reads a site pack from sites/<id>/.
 *
 * Every provider (this one, a future Sanity provider) implements
 * `ContentProvider` and returns schema-validated data, so templates never
 * depend on where content lives. See docs/content/README.md.
 */
export interface ContentProvider {
  site(): SiteConfig;
  pages(): PageCopy;
  all<C extends CollectionName>(collection: C): CollectionItem<C>[];
}

export type DeploymentEnv = "production" | "preview" | "development" | "test";

export function deploymentEnv(): DeploymentEnv {
  const v = process.env.DEPLOYMENT_ENV;
  return v === "production" || v === "preview" || v === "test" ? v : "development";
}

export function resolveSiteId(root = process.cwd()): string {
  const fromEnv = process.env.SITE_ID?.trim();
  const dir = path.join(root, "sites");
  const available = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "site.json")))
    : [];
  if (fromEnv) {
    if (!available.includes(fromEnv)) throw new Error(`SITE_ID="${fromEnv}" not found in sites/. Available: ${available.join(", ")}`);
    return fromEnv;
  }
  // A customer repository records its own pack at init, so SITE_ID is optional there.
  const marker = path.join(root, ".all8", "framework.json");
  const recorded = fs.existsSync(marker) ? (JSON.parse(fs.readFileSync(marker, "utf8")) as { siteId?: string }).siteId : undefined;
  if (recorded && available.includes(recorded)) return recorded;
  if (available.length === 1) return available[0]!;
  throw new Error(`Set SITE_ID. Site packs found: ${available.join(", ") || "none"}`);
}

export class ContentError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Content validation failed:\n- ${problems.join("\n- ")}`);
    this.problems = problems;
  }
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new ContentError([`${file}: invalid JSON (${(e as Error).message})`]);
  }
}

function formatIssues(file: string, error: z.ZodError): string[] {
  return error.issues.map((i) => `${file} → ${i.path.join(".") || "(root)"}: ${i.message}`);
}

type Loaded = {
  site: SiteConfig;
  pages: PageCopy;
  collections: { [C in CollectionName]: Array<CollectionItem<C> & { __file: string }> };
};

export function loadSitePack(siteDir: string): Loaded {
  const problems: string[] = [];
  const siteFile = path.join(siteDir, "site.json");
  const siteParsed = SiteConfigSchema.safeParse(readJson(siteFile));
  if (!siteParsed.success) problems.push(...formatIssues(siteFile, siteParsed.error));
  const pagesFile = path.join(siteDir, "content", "pages.json");
  const pagesParsed = PageCopySchema.safeParse(readJson(pagesFile));
  if (!pagesParsed.success) problems.push(...formatIssues(pagesFile, pagesParsed.error));

  const collections = {} as Loaded["collections"];
  for (const name of Object.keys(CollectionSchemas) as CollectionName[]) {
    const dir = path.join(siteDir, "content", name);
    const items: Array<Record<string, unknown>> = [];
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
        const file = path.join(dir, f);
        const parsed = CollectionSchemas[name].safeParse(readJson(file));
        if (!parsed.success) {
          problems.push(...formatIssues(file, parsed.error));
          continue;
        }
        const key = "slug" in parsed.data ? parsed.data.slug : parsed.data.id;
        if (`${key}.json` !== f) problems.push(`${file}: file name must match its slug/id ("${key}.json")`);
        items.push({ ...parsed.data, __file: file });
      }
    }
    (collections as Record<string, unknown>)[name] = items;
  }
  if (problems.length) throw new ContentError(problems);
  return { site: siteParsed.data!, pages: pagesParsed.data!, collections };
}

/** Is an entry visible in this deployment environment? */
export function isVisible(item: { status: string }, env: DeploymentEnv): boolean {
  if (item.status === "archived") return false;
  if (env === "production") return item.status === "published";
  return true; // drafts are visible (with a draft banner) on preview/dev for review
}

export function featureEnabled(site: SiteConfig, key: FeatureKey): boolean {
  return site.features[key] === true;
}

let cached: { key: string; provider: ContentProvider } | undefined;

export function repositoryProvider(root = process.cwd()): ContentProvider {
  const id = resolveSiteId(root);
  const env = deploymentEnv();
  const key = `${id}:${env}`;
  if (cached?.key === key) return cached.provider;
  const loaded = loadSitePack(path.join(root, "sites", id));
  const provider: ContentProvider = {
    site: () => loaded.site,
    pages: () => loaded.pages,
    all: (c) => (loaded.collections[c] as Array<{ status: string }>).filter((i) => isVisible(i, env)) as never,
  };
  cached = { key, provider };
  return provider;
}
