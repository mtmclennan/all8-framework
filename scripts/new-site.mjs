// Scaffolds a new customer site pack: node scripts/new-site.mjs <id> "<Public Name>" https://www.example.com
// Everything starts unverified and draft. Fill facts from the business, never by guessing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// --sites-dir <dir> writes the pack somewhere other than ./sites (used by tests and by `init`).
const argv = process.argv.slice(2);
const sdi = argv.indexOf("--sites-dir");
const sitesDir = sdi >= 0 ? argv.splice(sdi, 2)[1] : "sites";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [id, name, origin] = argv;
if (!id || !/^[a-z0-9-]+$/.test(id) || !name || !origin) {
  console.error('Usage: node scripts/new-site.mjs <id> "<Public Name>" https://www.example.com');
  process.exit(1);
}
const dir = path.join(sitesDir, id);
if (fs.existsSync(dir)) throw new Error(`${dir} already exists`);
const V = { status: "unverified", source: "TODO: business to supply" };
const w = (f, o) => {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
  fs.writeFileSync(path.join(dir, f), typeof o === "string" ? o : JSON.stringify(o, null, 2) + "\n");
};
w("site.json", {
  id, demo: false,
  legalName: { value: `TODO ${name} legal name`, verification: V },
  publicName: name,
  description: `TODO: one or two sentences saying what ${name} does, for whom and where (50–300 characters).`,
  canonicalOrigin: origin,
  brand: { logo: { src: "/site/brand/logo-placeholder.svg", width: 200, height: 50, alt: name }, icon: "/site/brand/icon-placeholder.svg", themeColor: "#1F4E79", defaultOgImage: "/site/brand/og-placeholder.svg" },
  schemaType: "LocalBusiness",
  contact: {
    phones: { value: [{ label: "Main", e164: "+15555550100", display: "TODO", primary: true }], verification: V },
    emails: { value: [{ label: "Main", address: "todo@example.com", primary: true }], verification: V },
    addresses: { value: [], verification: V },
  },
  conversion: { primary: { id: "request_quote", label: "Request a Quote", href: "/request-a-quote", kind: "quote" }, phoneCtaLabel: "Call", stickyMobileBar: true },
  navigation: { main: [{ label: "Services", href: "/services" }, { label: "Contact", href: "/contact" }], footer: [{ title: "Legal", links: [{ label: "Privacy", href: "/privacy" }, { label: "Accessibility", href: "/accessibility" }] }] },
  features: { services: true },
  seo: { titleTemplate: `%s | ${name}`, searchVerification: {}, aiCrawlers: { allowSearch: true, allowTraining: false }, llmsTxt: false },
  privacy: { model: "opt-in", googleConsentMode: "basic", consentMaxAgeDays: 365, respectGpc: true, jurisdictionPreset: "custom" },
  analytics: { attributionStorageDays: 30 },
  forms: { endpoint: "/api/leads", privacyNote: "We use your details only to respond to this request.", services: [] },
  legal: { privacyContactEmail: "todo@example.com", jurisdiction: "TODO" },
});
const seo = (t) => ({ title: t, description: `TODO: a specific 50–170 character description for this page on the ${name} website.`, noindex: false });
w("content/pages.json", {
  verification: V,
  home: { seo: seo(`TODO homepage title for ${name}`), h1: "TODO: what you do, for whom, where", lede: "TODO", problems: [], reasons: [], process: [], finalCta: { heading: "TODO", body: "TODO" } },
  contact: { seo: seo(`Contact ${name}`), h1: `Contact ${name}`, intro: "TODO" },
  quote: { seo: seo(`Request a Quote from ${name}`), h1: "Request a quote", intro: "TODO", nextSteps: [] },
});
w("content/legal/privacy.md", "# Privacy policy\n\n> **DRAFT — must be written for and approved by the business.**\n");
w("content/legal/accessibility.md", "# Accessibility\n\n> **DRAFT — must be approved by the business.**\n");
w("redirects.json", { redirects: [], gone: [] });
const deploy = JSON.parse(fs.readFileSync(path.join(root, "docs/templates/deploy.example.json"), "utf8"));
deploy.workerName = `${id}-site`;
deploy.production.routes = [{ pattern: new URL(origin).host, custom_domain: true }];
deploy.preview.allowedHosts = [`${id}-site-preview.replace-subdomain.workers.dev`, "localhost:8787"];
w("deploy.json", deploy);
w("public/brand/icon-placeholder.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#1F4E79"/><text x="256" y="320" text-anchor="middle" font-family="Arial" font-size="220" fill="#fff">${name.slice(0, 1)}</text></svg>\n`);
w("theme.css", fs.readFileSync(path.join(root, "docs/templates/theme.example.css"), "utf8"));
w("public/brand/logo-placeholder.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="50"><text x="0" y="32" font-family="Arial" font-size="20">${name}</text></svg>\n`);
w("public/brand/og-placeholder.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#1F4E79"/></svg>\n`);
console.log(`Created ${dir}. Next: fill TODOs from the business, then SITE_ID=${id} npm run validate:content`);
