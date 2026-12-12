import fs from "node:fs";
import path from "node:path";

import type { SiteConfig, Verification } from "../site/schema.ts";
import { loadSitePack, type DeploymentEnv } from "./repository.ts";
import { collectStrings, lintClaims } from "./claims.ts";
import type { CollectionName } from "./schemas.ts";

export type Finding = { level: "error" | "warning"; message: string };

/**
 * Cross-entry checks that a single schema cannot express:
 * references, duplicate slugs, media files, publishability, feature coverage.
 * Runs before every build (npm run validate:content) and in tests.
 */
export function validateSitePack(siteDir: string, env: DeploymentEnv): Finding[] {
  const findings: Finding[] = [];
  const err = (message: string) => findings.push({ level: "error", message });
  const warn = (message: string) => findings.push({ level: "warning", message });

  let pack: ReturnType<typeof loadSitePack>;
  try {
    pack = loadSitePack(siteDir);
  } catch (e) {
    const problems = (e as { problems?: string[] }).problems ?? [(e as Error).message];
    return problems.map((message) => ({ level: "error" as const, message }));
  }
  const { site, pages, collections } = pack;
  const production = env === "production";

  if (production && site.demo) err("Demo site packs can never be built for production.");

  // --- business facts -------------------------------------------------------
  const facts: Array<[string, Verification | undefined]> = [
    ["legalName", site.legalName.verification],
    ["contact.phones", site.contact.phones.verification],
    ["contact.emails", site.contact.emails.verification],
    ["contact.addresses", site.contact.addresses.verification],
    ["contact.hours", site.contact.hours?.verification],
    ["serviceArea", site.serviceArea?.verification],
    ["sameAs", site.sameAs?.verification],
    ["googleBusinessProfileUrl", site.googleBusinessProfileUrl?.verification],
    ["foundingYear", site.foundingYear?.verification],
    ...site.credentials.map((c, i) => [`credentials[${i}] ${c.name}`, c.verification] as [string, Verification]),
    ...site.storefronts.map((s, i) => [`storefronts[${i}] ${s.name}`, s.verification] as [string, Verification]),
  ];
  for (const [label, v] of facts) {
    if (!v) continue;
    if (production && v.status !== "confirmed") err(`site.json ${label} is "${v.status}" — confirm it with the business before a production build.`);
    else if (v.status === "unverified") warn(`site.json ${label} is unverified and must not ship.`);
  }

  if (production && pages.verification.status !== "confirmed") err(`content/pages.json verification is "${pages.verification.status}" — confirm home/about/contact copy before production.`);

  // --- collections ----------------------------------------------------------
  const keyOf = (i: Record<string, unknown>) => String(i.slug ?? i.id);
  const index = new Map<CollectionName, Map<string, { status: string }>>();
  for (const [name, items] of Object.entries(collections) as Array<[CollectionName, Array<Record<string, unknown> & { status: string; __file: string }>]>) {
    const seen = new Map<string, { status: string }>();
    for (const item of items) {
      const k = keyOf(item);
      if (seen.has(k)) err(`${name}: duplicate slug/id "${k}"`);
      seen.set(k, item);
      const v = item.verification as Verification;
      if (production && item.status === "published" && v.status !== "confirmed") {
        err(`${item.__file}: published but verification is "${v.status}". Confirm the claims or set status to "draft".`);
      }
    }
    index.set(name, seen);
  }

  // Route-level slug collisions within the shared /lp, /services… namespaces are
  // per-collection; collisions across top-level static routes are checked here.
  const reservedTop = new Set(["services", "industries", "projects", "service-areas", "resources", "faq", "contact", "request-a-quote", "privacy", "accessibility", "terms", "thank-you", "lp", "about"]);
  for (const s of index.get("services")?.keys() ?? []) if (reservedTop.has(s)) warn(`service slug "${s}" equals a top-level route name; consider a more descriptive slug`);

  const refChecks: Array<[CollectionName, string, CollectionName]> = [
    ["services", "industries", "industries"],
    ["services", "locations", "locations"],
    ["services", "projects", "projects"],
    ["services", "testimonials", "testimonials"],
    ["services", "related", "services"],
    ["industries", "services", "services"],
    ["industries", "projects", "projects"],
    ["locations", "services", "services"],
    ["locations", "projects", "projects"],
    ["projects", "services", "services"],
    ["articles", "relatedServices", "services"],
    ["faqs", "topics", "services"],
    ["testimonials", "services", "services"],
  ];
  for (const [from, field, to] of refChecks) {
    for (const item of collections[from] as Array<Record<string, unknown> & { __file: string; status: string }>) {
      for (const ref of (item[field] as string[] | undefined) ?? []) {
        const target = index.get(to)?.get(ref);
        if (!target) err(`${item.__file}: ${field} → "${ref}" does not exist in ${to}`);
        else if (production && item.status === "published" && target.status !== "published") warn(`${item.__file}: ${field} → "${ref}" is not published; the link will be hidden`);
      }
    }
  }
  for (const p of collections.projects) {
    if (p.industry && !index.get("industries")?.has(p.industry)) err(`${p.__file}: industry → "${p.industry}" does not exist`);
    if (p.testimonial && !index.get("testimonials")?.has(p.testimonial)) err(`${p.__file}: testimonial → "${p.testimonial}" does not exist`);
  }
  for (const a of collections.articles) if (a.author && !index.get("team")?.has(a.author)) err(`${a.__file}: author → "${a.author}" does not exist`);
  for (const lp of collections["landing-pages"]) {
    if (lp.targetService && !index.get("services")?.has(lp.targetService)) err(`${lp.__file}: targetService → "${lp.targetService}" does not exist`);
    for (const t of lp.proof.testimonials) if (!index.get("testimonials")?.has(t)) err(`${lp.__file}: proof testimonial "${t}" does not exist`);
    for (const p of lp.proof.projects) if (!index.get("projects")?.has(p)) err(`${lp.__file}: proof project "${p}" does not exist`);
  }

  // Unique SEO titles across everything indexable.
  const titles = new Map<string, string>();
  const seoItems = [
    ...(["services", "industries", "locations", "projects", "articles", "landing-pages"] as const).flatMap((c) =>
      (collections[c] as Array<{ seo: { title: string; noindex: boolean }; __file: string }>).map((i) => ({ seo: i.seo, file: i.__file })),
    ),
    { seo: pages.home.seo, file: "pages.json#home" },
    { seo: pages.contact.seo, file: "pages.json#contact" },
    { seo: pages.quote.seo, file: "pages.json#quote" },
  ];
  for (const { seo, file } of seoItems) {
    if (seo.noindex) continue;
    const prior = titles.get(seo.title.toLowerCase());
    if (prior) err(`Duplicate SEO title "${seo.title}" in ${file} and ${prior}`);
    titles.set(seo.title.toLowerCase(), file);
  }

  // --- media ----------------------------------------------------------------
  const publicDir = path.join(siteDir, "public");
  const checkMedia = (src: string | undefined, where: string) => {
    if (!src || !src.startsWith("/site/")) return;
    const file = path.join(publicDir, src.replace(/^\/site\//, ""));
    if (!fs.existsSync(file)) err(`${where}: media file missing → ${src} (expected ${path.relative(process.cwd(), file)})`);
  };
  checkMedia(site.brand.logo.src, "site.json brand.logo");
  checkMedia(site.brand.logoOnDark?.src, "site.json brand.logoOnDark");
  checkMedia(site.brand.defaultOgImage, "site.json brand.defaultOgImage");
  checkMedia(site.brand.icon, "site.json brand.icon");
  const walk = (value: unknown, where: string): void => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${where}[${i}]`));
    else if (value && typeof value === "object") {
      const o = value as Record<string, unknown>;
      if (typeof o.src === "string" && typeof o.alt === "string") {
        checkMedia(o.src, where);
        if (production && o.rightsCleared !== true) err(`${where}: image ${o.src} is not marked rightsCleared`);
      }
      for (const [k, v] of Object.entries(o)) if (k !== "__file") walk(v, `${where}.${k}`);
    }
  };
  for (const items of Object.values(collections)) for (const item of items as Array<{ __file: string }>) walk(item, item.__file);
  walk(pages, "pages.json");

  // --- legal and placeholders ---------------------------------------------
  for (const doc of ["privacy", "accessibility"]) {
    const file = path.join(siteDir, "content", "legal", `${doc}.md`);
    if (!fs.existsSync(file)) (production ? err : warn)(`content/legal/${doc}.md is missing`);
    else if (production && /\bDRAFT\b/.test(fs.readFileSync(file, "utf8"))) err(`content/legal/${doc}.md is still marked DRAFT`);
  }
  for (const src of [site.brand.logo.src, site.brand.logoOnDark?.src, site.brand.defaultOgImage, site.brand.icon]) {
    if (production && src && /placeholder/i.test(src)) err(`${src} is a placeholder asset; supply the real file before production`);
  }

  // Scaffolded packs mark every unknown with "TODO". None may reach production, even in a field marked confirmed.
  const todo = (label: string, obj: unknown) => {
    const hit = collectStrings(obj).find((t) => /\bTODO\b/.test(t));
    if (hit) (production ? err : warn)(`${label} still contains a TODO: "${hit.slice(0, 80)}"`);
  };
  todo("site.json", site);
  todo("content/pages.json", pages);
  for (const items of Object.values(collections)) for (const item of items as Array<{ __file: string; status: string }>) if (item.status === "published") todo(item.__file, item);

  if (!site.brand.icon) warn("brand.icon is not set; favicons are generated from the logo. Supply a square icon for sharp results.");

  // --- claims -------------------------------------------------------------
  // Unconfirmed wording is linted; confirmed entries were reviewed by the business.
  const lintItem = (label: string, obj: unknown, v: Verification | undefined, isPublished: boolean) => {
    if (v?.status === "confirmed") return;
    for (const text of collectStrings(obj)) {
      for (const hit of lintClaims(text)) {
        const msg = `${label}: "${hit.text}" — ${hit.message}`;
        if (hit.level === "error" && (production || isPublished)) err(msg);
        else warn(msg);
      }
    }
  };
  for (const [name, items] of Object.entries(collections)) {
    for (const item of items as Array<{ __file: string; status: string; verification: Verification }>) lintItem(path.basename(item.__file) + ` (${name})`, item, item.verification, item.status === "published");
  }
  lintItem("pages.json", pages, pages.verification, true);

  // Testimonials: published ones must name a written permission in the note.
  for (const t of collections.testimonials) {
    if (t.status === "published" && t.verification.status === "confirmed" && !/permission/i.test(t.verification.note ?? "")) {
      err(`${t.__file}: published testimonial must record the customer's written permission in verification.note`);
    }
  }
  // Confirmed entries must say who confirmed and when.
  for (const items of Object.values(collections)) {
    for (const item of items as Array<{ __file: string; verification: Verification }>) {
      if (item.verification.status === "confirmed" && (!item.verification.checkedOn || !item.verification.note)) {
        err(`${item.__file}: "confirmed" requires verification.checkedOn and a note saying who confirmed it`);
      }
    }
  }

  // --- features -------------------------------------------------------------
  const featureCollections: Array<[keyof SiteConfig["features"], CollectionName]> = [
    ["services", "services"],
    ["industries", "industries"],
    ["projects", "projects"],
    ["locations", "locations"],
    ["articles", "articles"],
    ["faq", "faqs"],
    ["landingPages", "landing-pages"],
  ];
  for (const [feature, coll] of featureCollections) {
    if (site.features[feature] && (collections[coll] as Array<{ status: string }>).filter((i) => i.status === "published").length === 0) {
      (production ? err : warn)(`Feature "${feature}" is enabled but has no published ${coll}. Disable it or publish content (empty sections are not generated).`);
    }
  }
  return findings;
}
