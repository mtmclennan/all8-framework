import fs from "node:fs";
import path from "node:path";

import type { NextConfig } from "next";

/**
 * Static-first: every public page is prerendered to HTML at build time and
 * served from Cloudflare Workers Static Assets. Dynamic behaviour (lead
 * intake, uploads) lives in the Worker under /worker. See DECISIONS.md D-001.
 */
function siteId(): string | undefined {
  if (process.env.SITE_ID) return process.env.SITE_ID.trim();
  // Customer repositories record their pack at `npm run framework -- init` (same rule as prepare-site).
  const marker = path.join(process.cwd(), ".all8", "framework.json");
  if (fs.existsSync(marker)) return (JSON.parse(fs.readFileSync(marker, "utf8")) as { siteId?: string }).siteId;
  const dir = path.join(process.cwd(), "sites");
  const packs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "site.json"))) : [];
  return packs.length === 1 ? packs[0] : undefined;
}

function turnstileSiteKey(): string {
  const production = process.env.DEPLOYMENT_ENV === "production";
  let key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
  if (!key) {
    // Fall back to the public key in the selected site's deploy.json for this target.
    const id = siteId();
    const file = id ? path.join(process.cwd(), "sites", id, "deploy.json") : "";
    if (file && fs.existsSync(file)) {
      try {
        key = (JSON.parse(fs.readFileSync(file, "utf8"))[production ? "production" : "preview"]?.turnstileSiteKey as string | undefined) ?? "";
      } catch {
        key = "";
      }
    }
  }
  // Cloudflare's published test site keys (1x/2x/3x00…) never belong in a production build.
  if (production && /^[123]x0{20,}[A-F]{2}$/.test(key.trim())) throw new Error("Production build refused: the Turnstile site key is a Cloudflare test key.");
  return key;
}

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: false,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true }, // responsive variants are generated ahead of time: scripts/images.ts
  env: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: turnstileSiteKey() },
};

export default nextConfig;
