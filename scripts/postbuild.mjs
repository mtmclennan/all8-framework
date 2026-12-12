// Runs after `next build`. Two jobs:
//  1. Prune: delete outputs of inactive modules (pages that rendered the 404
//     template) so the CDN returns a real 404 instead of a soft 404.
//  2. Verify: fail the build on broken internal links, bad redirects, sitemap
//     errors, missing metadata, duplicate titles, invalid JSON-LD, or
//     indexability that does not match the deployment environment.
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "out");
const env = ["production", "preview", "test"].includes(process.env.DEPLOYMENT_ENV) ? process.env.DEPLOYMENT_ENV : "development";
const production = env === "production";
const errors = [];
const warnings = [];

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const rel = (f) => "/" + path.relative(OUT, f).split(path.sep).join("/");
const routeOf = (f) => {
  const r = rel(f).replace(/\.html$/, "");
  return r === "/index" ? "/" : r;
};
const SPECIAL = new Set(["/404", "/_not-found"]);

// ---------------------------------------------------------------- 1. prune
let pruned = 0;
for (const file of walk(OUT).filter((f) => f.endsWith(".html"))) {
  const route = routeOf(file);
  if (SPECIAL.has(route)) continue;
  const html = fs.readFileSync(file, "utf8");
  // notFound() in a static route exports either the error shell or the 404 template.
  if (route.includes("__inactive__") || html.includes('<html id="__next_error__"') || /<main[^>]*data-all8-not-found/.test(html)) {
    const base = file.replace(/\.html$/, "");
    for (const p of [file, `${base}.txt`, base]) fs.rmSync(p, { recursive: true, force: true });
    pruned++;
  }
}
for (const dir of walk(OUT).map((f) => path.dirname(f))) {
  if (dir.includes("__inactive__")) fs.rmSync(dir, { recursive: true, force: true });
}
const llms = path.join(OUT, "llms.txt");
if (fs.existsSync(llms) && fs.statSync(llms).size === 0) fs.rmSync(llms);
// Remove now-empty directories.
const removeEmpty = (dir) => {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) if (d.isDirectory()) removeEmpty(path.join(dir, d.name));
  if (dir !== OUT && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
};
removeEmpty(OUT);

// ---------------------------------------------------------------- 2. verify
const htmlFiles = walk(OUT).filter((f) => f.endsWith(".html"));
const routes = new Set(htmlFiles.map(routeOf));
const assets = new Set(walk(OUT).map(rel));
const redirects = fs.existsSync(path.join(OUT, "_redirects"))
  ? fs.readFileSync(path.join(OUT, "_redirects"), "utf8").split("\n").filter(Boolean).map((l) => l.split(/\s+/))
  : [];
const redirectSources = new Set(redirects.map(([from]) => from));

for (const [from, to] of redirects) {
  if (!routes.has(to)) errors.push(`_redirects: ${from} → ${to} but ${to} is not in the build (draft or missing page)`);
  if (routes.has(from)) errors.push(`_redirects: source ${from} is also a live page`);
}

const meta = (html, re) => html.match(re)?.[1];
const titles = new Map();
for (const file of htmlFiles) {
  const route = routeOf(file);
  if (SPECIAL.has(route)) continue;
  const html = fs.readFileSync(file, "utf8");
  const robots = meta(html, /<meta name="robots" content="([^"]+)"/) ?? "";
  const noindex = /noindex/.test(robots);
  if (!production && !noindex) errors.push(`${route}: non-production page is indexable (robots="${robots}")`);

  const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
  if (h1s !== 1) errors.push(`${route}: expected exactly one <h1>, found ${h1s}`);
  const title = meta(html, /<title>([^<]*)<\/title>/);
  if (!title) errors.push(`${route}: missing <title>`);
  if (!/<html[^>]+lang="/.test(html)) errors.push(`${route}: missing lang attribute`);

  if (route !== "/thank-you") {
    const desc = meta(html, /<meta name="description" content="([^"]*)"/);
    const canonical = meta(html, /<link rel="canonical" href="([^"]+)"/);
    if (!desc) errors.push(`${route}: missing meta description`);
    if (!canonical) errors.push(`${route}: missing canonical`);
    else {
      const cpath = new URL(canonical).pathname;
      if (cpath !== route && !(route === "/" && cpath === "/")) warnings.push(`${route}: canonical points elsewhere (${cpath})`);
    }
    const og = meta(html, /<meta property="og:image" content="([^"]+)"/);
    if (!og) errors.push(`${route}: missing og:image`);
    else {
      const ogPath = new URL(og).pathname;
      if (!/\.(png|jpe?g)$/i.test(ogPath)) errors.push(`${route}: og:image must be PNG or JPEG (${ogPath})`);
      else if (!assets.has(ogPath)) errors.push(`${route}: og:image file missing (${ogPath})`);
    }
    if (!/<link rel="icon"/.test(html)) warnings.push(`${route}: no favicon link`);
    if (title && !noindex) {
      if (titles.has(title)) errors.push(`duplicate <title> "${title}" on ${route} and ${titles.get(title)}`);
      titles.set(title, route);
    }
  }

  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(m[1]);
      if (data["@context"] !== "https://schema.org") errors.push(`${route}: JSON-LD missing @context`);
    } catch (e) {
      errors.push(`${route}: JSON-LD does not parse (${e.message})`);
    }
  }

  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    const href = m[1].replace(/&amp;/g, "&");
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    const p = href.split(/[?#]/)[0] || "/";
    if (redirectSources.has(p)) errors.push(`${route}: links to ${p}, which redirects — link to the destination instead`);
    else if (!routes.has(p) && !assets.has(p)) errors.push(`${route}: broken internal link → ${href}`);
  }
  for (const m of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
    const src = m[1];
    if (src.startsWith("/") && !assets.has(src.split("?")[0])) errors.push(`${route}: missing image ${src}`);
  }
  for (const m of html.matchAll(/\bsrcSet="([^"]+)"/gi)) {
    for (const c of m[1].split(",")) {
      const src = c.trim().split(/\s+/)[0];
      if (src?.startsWith("/") && !assets.has(src)) errors.push(`${route}: missing srcset image ${src}`);
    }
  }
}

// Sitemap: every URL exists, is indexable, and nothing indexable is missing.
const sitemapFile = path.join(OUT, "sitemap.xml");
if (fs.existsSync(sitemapFile)) {
  const urls = [...fs.readFileSync(sitemapFile, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const inSitemap = new Set(urls);
  for (const u of urls) {
    if (!routes.has(u)) errors.push(`sitemap: ${u} is not in the build`);
    else {
      const html = fs.readFileSync(path.join(OUT, u === "/" ? "index.html" : `${u}.html`), "utf8");
      if (production && /<meta name="robots" content="[^"]*noindex/.test(html)) errors.push(`sitemap: ${u} is noindex`);
    }
  }
  if (production) {
    for (const r of routes) {
      if (SPECIAL.has(r) || r === "/thank-you" || inSitemap.has(r)) continue;
      const html = fs.readFileSync(path.join(OUT, r === "/" ? "index.html" : `${r}.html`), "utf8");
      if (!/<meta name="robots" content="[^"]*noindex/.test(html)) warnings.push(`indexable page ${r} is missing from the sitemap`);
    }
  }
} else errors.push("sitemap.xml missing");

for (const w of warnings) console.warn(`  warn  ${w}`);
for (const e of errors) console.error(`  ERROR ${e}`);
console.log(`[postbuild] env=${env}: pruned ${pruned} inactive page(s); ${routes.size} pages checked; ${errors.length} error(s), ${warnings.length} warning(s)`);
if (errors.length) process.exit(1);
