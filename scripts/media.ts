// Build-time media pipeline for the selected site (runs from prepare-site):
//  1. Responsive WebP variants + a manifest the <Picture> component uses for srcset.
//  2. A 1200×630 PNG social image for every page (title + brand), plus a PNG default.
//  3. Favicons and app icons + web manifest from brand.icon (or the logo).
// Outputs are cached in .cache/media/<site>/ so unchanged images are not reprocessed.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import sharp, { type OverlayOptions } from "sharp";

import { deploymentEnv, isVisible, loadSitePack, resolveSiteId } from "../src/lib/content/repository.ts";

const WIDTHS = [480, 800, 1200, 1600, 2000];
const RASTER = /\.(jpe?g|png|webp|avif)$/i;

const root = process.cwd();
const id = resolveSiteId();
const env = deploymentEnv();
const siteDir = path.join(root, "sites", id);
const publicSite = path.join(root, "public", "site");
const cache = path.join(root, ".cache", "media", id);
fs.mkdirSync(cache, { recursive: true });
const { site, pages, collections } = loadSitePack(siteDir);

const hashFile = (f: string) => crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex").slice(0, 12);
const walk = (d: string): string[] => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);

async function cached(key: string, out: string, make: (tmp: string) => Promise<void>) {
  const c = path.join(cache, key);
  if (!fs.existsSync(c)) {
    fs.mkdirSync(path.dirname(c), { recursive: true });
    await make(c);
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(c, out);
}

// ------------------------------------------------------------ 1. responsive images
type Variant = { w: number; src: string };
const manifest: Record<string, { width: number; height: number; variants: Variant[] }> = {};
let generated = 0;
for (const file of walk(path.join(siteDir, "public")).filter((f) => RASTER.test(f))) {
  const rel = path.relative(path.join(siteDir, "public"), file).split(path.sep).join("/");
  const src = `/site/${rel}`;
  const meta = await sharp(file).metadata();
  if (!meta.width || !meta.height) continue;
  const h = hashFile(file);
  const widths = WIDTHS.filter((w) => w < meta.width!).concat(meta.width! <= 2000 ? [meta.width!] : []);
  const variants: Variant[] = [];
  for (const w of [...new Set(widths)].sort((a, b) => a - b)) {
    const name = `${rel.replace(RASTER, "")}-${w}.webp`;
    await cached(`v/${h}-${w}.webp`, path.join(publicSite, "_v", name), async (tmp) => {
      await sharp(file).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 78, effort: 4 }).toFile(tmp);
      generated++;
    });
    variants.push({ w, src: `/site/_v/${name}` });
  }
  manifest[src] = { width: meta.width, height: meta.height, variants };
}

// ------------------------------------------------------------ 2. social images
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
function wrap(text: string, max: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if ((line + " " + word).trim().length > max && line) {
      lines.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/\s+\S*$/, "")}…`;
    return kept;
  }
  return lines;
}

const theme = fs.readFileSync(path.join(siteDir, "theme.css"), "utf8");
const token = (name: string, fallback: string) => theme.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? fallback;
const bg = site.brand.ogBackground ?? token("surface-dark", "#222222");
const accent = token("brand-bright", token("brand", "#0076FF"));
const onDark = token("on-dark", "#FFFFFF");
const logoFile = path.join(siteDir, "public", (site.brand.logoOnDark ?? site.brand.logo).src.replace(/^\/site\//, ""));

async function logoPng(height: number): Promise<Buffer | undefined> {
  if (!fs.existsSync(logoFile)) return undefined;
  // Light logos on a dark card: put the logo on a white pill so any logo stays legible.
  const img = await sharp(logoFile, { density: 300 }).resize({ height, fit: "inside" }).png().toBuffer();
  const m = await sharp(img).metadata();
  const pad = 18;
  return sharp({ create: { width: (m.width ?? 0) + pad * 2, height: height + pad * 2, channels: 4, background: "#FFFFFF" } })
    .composite([{ input: img, left: pad, top: pad }])
    .png()
    .toBuffer();
}
const logo = await logoPng(64);

async function ogImage(title: string, eyebrow: string, out: string) {
  const key = crypto.createHash("sha1").update(JSON.stringify([title, eyebrow, bg, accent, onDark, logo ? logo.length : 0, site.publicName])).digest("hex").slice(0, 16);
  await cached(`og/${key}.png`, out, async (tmp) => {
    const lines = wrap(title, 30, 3);
    const size = lines.length > 2 ? 60 : 68;
    const startY = 330 - ((lines.length - 1) * size * 1.15) / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <rect width="1200" height="630" fill="${bg}"/>
      <rect x="0" y="606" width="1200" height="24" fill="${accent}"/>
      <rect x="80" y="${startY - size - 40}" width="72" height="8" fill="${accent}"/>
      ${eyebrow ? `<text x="80" y="${startY - size - 56}" font-family="Open Sans, DejaVu Sans, Arial, sans-serif" font-size="26" font-weight="700" letter-spacing="2" fill="${accent}">${esc(eyebrow.toUpperCase())}</text>` : ""}
      ${lines.map((l, i) => `<text x="80" y="${startY + i * size * 1.15}" font-family="Open Sans, DejaVu Sans, Arial, sans-serif" font-size="${size}" font-weight="700" fill="${onDark}">${esc(l)}</text>`).join("")}
      <text x="80" y="560" font-family="Open Sans, DejaVu Sans, Arial, sans-serif" font-size="28" fill="${onDark}" opacity="0.85">${esc(site.publicName)}</text>
    </svg>`;
    const layers: OverlayOptions[] = [{ input: Buffer.from(svg), left: 0, top: 0 }];
    if (logo) {
      const m = await sharp(logo).metadata();
      layers.push({ input: logo, left: 1200 - 80 - (m.width ?? 0), top: 70 });
    }
    await sharp({ create: { width: 1200, height: 630, channels: 3, background: bg } }).composite(layers).png({ compressionLevel: 9 }).toFile(tmp);
  });
}

const ogRoutes: Array<{ key: string; title: string; eyebrow: string }> = [{ key: "default", title: site.tagline ?? site.description.split(".")[0] ?? site.publicName, eyebrow: "" }];
const vis = <T extends { status: string }>(items: T[]) => items.filter((i) => isVisible(i, env));
ogRoutes.push({ key: "home", title: pages.home.h1, eyebrow: "" });
if (pages.about) ogRoutes.push({ key: "about", title: pages.about.h1, eyebrow: "About" });
ogRoutes.push({ key: "contact", title: pages.contact.h1, eyebrow: "" }, { key: "request-a-quote", title: pages.quote.h1, eyebrow: "" });
for (const s of vis(collections.services)) ogRoutes.push({ key: `services/${s.slug}`, title: s.h1, eyebrow: s.category ?? "Service" });
for (const i of vis(collections.industries)) ogRoutes.push({ key: `industries/${i.slug}`, title: i.h1, eyebrow: "Industry" });
for (const l of vis(collections.locations)) ogRoutes.push({ key: `service-areas/${l.slug}`, title: l.h1, eyebrow: "Service area" });
for (const p of vis(collections.projects)) ogRoutes.push({ key: `projects/${p.slug}`, title: p.title, eyebrow: "Project" });
for (const a of vis(collections.articles)) ogRoutes.push({ key: `resources/${a.slug}`, title: a.title, eyebrow: "Guide" });
for (const lp of vis(collections["landing-pages"])) ogRoutes.push({ key: `lp/${lp.slug}`, title: lp.headline, eyebrow: "" });
const og: Record<string, string> = {};
for (const r of ogRoutes) {
  const out = path.join(publicSite, "_og", `${r.key}.png`);
  await ogImage(r.title, r.eyebrow, out);
  og[r.key] = `/site/_og/${r.key}.png`;
}

// ------------------------------------------------------------ 3. icons
const iconSrc = path.join(siteDir, "public", (site.brand.icon ?? site.brand.logo.src).replace(/^\/site\//, ""));
const iconBg = token("surface", "#FFFFFF");
async function square(size: number, padRatio: number) {
  const inner = Math.round(size * (1 - padRatio * 2));
  const img = await sharp(iconSrc, { density: 384 }).resize({ width: inner, height: inner, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: iconBg } }).composite([{ input: img, gravity: "center" }]).png().toBuffer();
}
function ico(pngs: Array<{ size: number; data: Buffer }>): Buffer {
  const header = Buffer.alloc(6 + pngs.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach((p, i) => {
    const o = 6 + i * 16;
    header.writeUInt8(p.size >= 256 ? 0 : p.size, o);
    header.writeUInt8(p.size >= 256 ? 0 : p.size, o + 1);
    header.writeUInt16LE(1, o + 4);
    header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(p.data.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += p.data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}
const icons: Record<string, string> = {};
if (fs.existsSync(iconSrc)) {
  const pub = path.join(root, "public");
  const isSquare = await sharp(iconSrc).metadata().then((m) => m.width === m.height);
  const pad = isSquare ? 0.08 : 0.06;
  const small = await Promise.all([16, 32, 48].map(async (s) => ({ size: s, data: await square(s, pad) })));
  fs.writeFileSync(path.join(pub, "favicon.ico"), ico(small));
  for (const [name, size, p] of [["icon-192.png", 192, pad], ["icon-512.png", 512, pad], ["apple-touch-icon.png", 180, 0.12], ["icon-maskable-512.png", 512, 0.2]] as const) {
    fs.writeFileSync(path.join(pub, name), await square(size, p));
  }
  fs.writeFileSync(
    path.join(pub, "site.webmanifest"),
    JSON.stringify({
      name: site.publicName,
      short_name: site.publicName.slice(0, 12),
      start_url: "/",
      display: "browser",
      background_color: iconBg,
      theme_color: site.brand.themeColor,
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }, null, 2),
  );
  Object.assign(icons, { ico: "/favicon.ico", apple: "/apple-touch-icon.png", manifest: "/site.webmanifest", png192: "/icon-192.png" });
  if (!isSquare && !site.brand.icon) console.warn("  warn  brand.icon not set; icons were made from the (non-square) logo. Supply a square icon.");
}

fs.mkdirSync(path.join(root, "src", "generated"), { recursive: true });
fs.writeFileSync(path.join(root, "src", "generated", "media.json"), JSON.stringify({ images: manifest, og, icons }, null, 2));
console.log(`[media] site=${id}: ${Object.keys(manifest).length} image(s), ${generated} new variant(s), ${Object.keys(og).length} social image(s), icons ${icons.ico ? "yes" : "no"}`);
