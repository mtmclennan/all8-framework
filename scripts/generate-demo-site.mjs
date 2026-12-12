// Generates the DEMONSTRATION site pack. Every value here is fictitious,
// Run from sites/demo: node ../../scripts/generate-demo-site.mjs
// labelled as demonstration data, and the pack can never build for production.
import fs from "node:fs";

import sharp from "sharp";
const V = { status: "unverified", source: "ALL8 demonstration data — fictitious business" };
const w = (p, o) => { fs.mkdirSync(p.split("/").slice(0, -1).join("/") || ".", { recursive: true }); fs.writeFileSync(p, JSON.stringify(o, null, 2) + "\n"); };
const d = "2026-12-12";
const img = (src, alt) => ({ src, alt, width: 2400, height: 1500, rightsCleared: true });

// Demonstration "photographs": generated raster images (clearly labelled) so the
// responsive image pipeline is exercised end to end.
fs.mkdirSync("public/images", { recursive: true });
for (const [name, a, b] of [["plant-room", "#0E4D64", "#1B6F8C"], ["boiler-install", "#14212B", "#F2A541"]]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="2400" height="1500" fill="url(#g)"/><rect x="500" y="500" width="450" height="700" rx="30" fill="#fff" opacity=".85"/><rect x="1450" y="500" width="450" height="700" rx="30" fill="#fff" opacity=".85"/><text x="1200" y="300" text-anchor="middle" font-family="DejaVu Sans, Arial" font-size="90" fill="#fff">DEMONSTRATION IMAGE</text></svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toFile(`public/images/${name}.jpg`);
}
fs.rmSync("public/images/plant-room.svg", { force: true });
fs.writeFileSync("public/brand/icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#0E4D64"/><text x="256" y="330" text-anchor="middle" font-family="DejaVu Sans, Arial" font-size="260" font-weight="700" fill="#F2A541">H</text></svg>`);

w("site.json", {
  id: "demo", demo: true,
  legalName: { value: "Harbourline Mechanical Ltd. (demonstration)", verification: V },
  publicName: "Harbourline Mechanical (Demo)",
  tagline: "Demonstration plumbing & heating contractor",
  description: "DEMONSTRATION DATA. Harbourline Mechanical is a fictitious plumbing and heating contractor used to prove the ALL8 framework can produce a different business from configuration alone.",
  canonicalOrigin: "https://demo-mechanical.example",
  brand: { logo: { src: "/site/brand/logo.svg", width: 240, height: 48, alt: "Harbourline Mechanical (demo)" }, icon: "/site/brand/icon.svg", themeColor: "#0E4D64", defaultOgImage: "/site/brand/og.svg" },
  schemaType: "Plumber",
  contact: {
    phones: { value: [{ label: "Office", e164: "+15555550100", display: "555-555-0100", primary: true }], verification: V },
    emails: { value: [{ label: "Office", address: "office@demo-mechanical.example", primary: true }], verification: V },
    addresses: { value: [{ label: "Shop", streetAddress: "100 Example Street", addressLocality: "Sampleton", addressRegion: "ON", postalCode: "A1A 1A1", addressCountry: "CA", public: false }], verification: V },
    hours: { value: [{ dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], opens: "07:30", closes: "17:00" }], verification: V },
  },
  serviceArea: { value: { summary: "Sampleton and the surrounding county (demonstration)", regions: [{ name: "Sampleton", type: "City" }, { name: "Example County", type: "AdministrativeArea" }] }, verification: V },
  credentials: [{ name: "Demonstration licence", kind: "license", detail: "Fictitious — shows how verified credentials render", verification: V }],
  storefronts: [],
  conversion: { primary: { id: "book_service", label: "Book a Service Call", href: "/request-a-quote", kind: "quote" }, secondary: { id: "call", label: "Call 555-555-0100", href: "tel:+15555550100", kind: "call" }, phoneCtaLabel: "Call", stickyMobileBar: true },
  navigation: {
    main: [{ label: "Services", href: "/services" }, { label: "Industries", href: "/industries" }, { label: "Projects", href: "/projects" }, { label: "Service Areas", href: "/service-areas" }, { label: "Resources", href: "/resources" }, { label: "FAQ", href: "/faq" }],
    footer: [{ title: "Company", links: [{ label: "About", href: "/about" }, { label: "Contact", href: "/contact" }] }, { title: "Legal", links: [{ label: "Privacy", href: "/privacy" }, { label: "Accessibility", href: "/accessibility" }] }],
  },
  features: { services: true, industries: true, projects: true, locations: true, articles: true, faq: true, landingPages: true, emergencyServices: false },
  seo: { titleTemplate: "%s | Harbourline (Demo)", searchVerification: {}, aiCrawlers: { allowSearch: true, allowTraining: false }, llmsTxt: true },
  privacy: { model: "opt-in", googleConsentMode: "basic", consentMaxAgeDays: 365, respectGpc: true, jurisdictionPreset: "ca-on" },
  analytics: { gtmContainerId: "GTM-DEMO000", attributionStorageDays: 30 },
  forms: {
    endpoint: "/api/leads",
    privacyNote: "Demonstration form. Submissions on this demo are not delivered to any business.",
    services: [{ value: "boiler-replacement", label: "Boiler replacement" }, { value: "backflow-testing", label: "Backflow testing" }, { value: "other", label: "Something else" }],
    definitions: {
      quote: { fields: { phone: "required", siteLocation: "required", uploads: "optional" }, custom: [{ key: "buildingType", label: "Building type", type: "select", required: true, options: ["Office", "Multi-residential", "Retail", "Industrial"] }, { key: "boilerAge", label: "Approximate boiler age (years)", type: "number", required: false }] },
      callback: { fields: { phone: "required", company: "hidden" } },
    },
    acknowledgment: { subject: "We received your request (demo)", paragraphs: ["Hi {{name}}, this is a demonstration acknowledgment from a fictitious business.", "A real business would explain when it will reply."], signature: "Harbourline Mechanical (demo)", maxPerRecipientPerDay: 1, verification: V },
  },
  uploads: { mode: "documents", maxFiles: 5, maxMb: 10, maxMegapixels: 40 },
  layout: { hero: "stacked", cards: "elevated", headerStyle: "dark", homeSections: ["services", "proof", "process", "projects", "industries", "testimonials", "faq", "coverage", "problems", "reasons"] },
  legal: { privacyContactEmail: "privacy@demo-mechanical.example", jurisdiction: "Ontario, Canada (demonstration)" },
});

w("redirects.json", { redirects: [{ from: "/old-boilers", to: "/services/boiler-replacement" }], gone: ["/discontinued-offer"] });

const seo = (title, description) => ({ title, description, noindex: false });
w("content/pages.json", {
  verification: V,
  home: { seo: seo("Commercial Boiler & Backflow Services (Demo)", "DEMONSTRATION: a fictitious plumbing and heating contractor showing how the ALL8 framework renders a second, different business."), h1: "Commercial boiler replacement and backflow testing in Sampleton", lede: "Demonstration content. Harbourline replaces commercial boilers and tests backflow preventers for property managers across Example County.", problems: [{ title: "A boiler is near end of life", body: "Frequent lockouts, rising fuel use or a failed inspection." }, { title: "A backflow test is due", body: "Annual testing and municipal reporting deadlines." }], reasons: [{ title: "Scheduled around tenants", body: "Shutdowns planned in agreed windows (demonstration)." }], process: [{ title: "Site visit", body: "We assess the plant room." }, { title: "Written scope", body: "You receive a scope and price." }, { title: "Install and commission", body: "We install, test and hand over records." }], finalCta: { heading: "Planning a replacement?", body: "Book a site visit (demonstration)." } },
  about: { seo: seo("About Harbourline Mechanical (Demo)", "DEMONSTRATION about page for a fictitious contractor used to validate the ALL8 service-business framework."), h1: "About Harbourline (demonstration)", body: "Harbourline Mechanical is **fictitious**. It exists to show that the framework separates business data from code." },
  contact: { seo: seo("Contact Harbourline Mechanical (Demo)", "DEMONSTRATION contact page. Forms on this demonstration site do not reach a real business."), h1: "Contact Harbourline (demo)", intro: "Demonstration contact page." },
  quote: { seo: seo("Book a Service Call (Demo)", "DEMONSTRATION quote request page showing service-specific fields, consent and attribution capture."), h1: "Book a service call", intro: "Demonstration quote form.", nextSteps: ["We confirm details", "We book a visit"] },
});

const svc = (slug, name, extra) => w(`content/services/${slug}.json`, { slug, status: "published", verification: V, seo: seo(`${name} for Commercial Buildings (Demo)`, `DEMONSTRATION service page: ${name.toLowerCase()} for commercial property managers in the fictitious town of Sampleton.`), updatedOn: d, name, intent: { audience: "Commercial property managers", searchIntent: `${name} contractor` }, h1: `${name} for commercial buildings`, intro: `Demonstration: Harbourline provides ${name.toLowerCase()} for commercial and multi-residential buildings in Sampleton and Example County.`, ...extra });
svc("boiler-replacement", "Boiler replacement", { heroImage: img("/site/images/plant-room.jpg", "Illustration of a commercial boiler plant room (demonstration)"), gallery: [img("/site/images/boiler-install.jpg", "Illustration of a boiler installation in progress (demonstration)")], problems: [{ title: "Repeated lockouts", body: "Ageing controls and heat exchangers." }], capabilities: [{ title: "Like-for-like and high-efficiency upgrades", body: "Condensing boiler replacements with new controls." }], included: ["Removal and disposal of the old boiler", "Venting and gas piping changes", "Commissioning and combustion test"], notIncluded: ["Asbestos abatement (quoted separately by a licensed contractor)"], process: [{ title: "Survey", body: "Load and venting review." }, { title: "Install", body: "Scheduled shutdown." }], costFactors: ["Boiler size and venting", "Access to the plant room"], durationFactors: ["Equipment lead times"], quoteChecklist: ["Boiler nameplate photo", "Building size"], faqs: [{ question: "How long is the heat off during a boiler replacement?", answer: "Demonstration answer: usually one to three days, scheduled in advance." }], industries: ["property-management"], locations: ["sampleton"], projects: ["office-tower-boiler"], testimonials: ["demo-property-manager"], related: ["backflow-testing"], order: 10 });
svc("backflow-testing", "Backflow testing", { included: ["Annual test", "Municipal report submission"], faqs: [{ question: "How often must a backflow preventer be tested?", answer: "Demonstration answer: typically once a year, depending on the municipality." }], related: ["boiler-replacement"], order: 20 });

w("content/industries/property-management.json", { slug: "property-management", status: "published", verification: V, seo: seo("Plumbing & Heating for Property Managers (Demo)", "DEMONSTRATION industry page showing how services, projects and FAQs connect for property managers."), updatedOn: d, name: "Property management", h1: "Plumbing and heating for property managers", intro: "Demonstration: planned replacements and compliance testing scheduled around tenants.", challenges: [{ title: "Tenant disruption", body: "Work must fit shutdown windows." }], services: ["boiler-replacement", "backflow-testing"], projects: ["office-tower-boiler"] });
w("content/locations/sampleton.json", { slug: "sampleton", status: "published", verification: V, seo: seo("Commercial Plumbing & Heating in Sampleton (Demo)", "DEMONSTRATION location page with genuinely local details, showing the framework's guard against doorway pages."), updatedOn: d, name: "Sampleton", h1: "Commercial plumbing and heating in Sampleton", intro: "Demonstration: Harbourline's shop is in Sampleton, so most service calls here are same-week.", localDetails: "Demonstration local detail. Sampleton's older downtown buildings commonly have atmospheric-vented boilers in basement plant rooms with narrow stair access, which affects how replacement equipment is brought in. The (fictitious) municipality requires backflow test reports to be filed online within 14 days of the test. Most of our projects here are four- to eight-storey mixed-use buildings along the harbour.", region: { name: "Sampleton", type: "City" }, services: ["boiler-replacement", "backflow-testing"], projects: ["office-tower-boiler"] });
w("content/projects/office-tower-boiler.json", { slug: "office-tower-boiler", status: "published", verification: V, seo: seo("Office Building Boiler Replacement Case Study (Demo)", "DEMONSTRATION case study showing the project template: challenge, work performed, constraints and outcome."), updatedOn: d, title: "Boiler replacement in an occupied office building (demo)", summary: "Demonstration project: two ageing boilers replaced with condensing units while the building stayed occupied.", industry: "property-management", challenge: "The building had to stay heated during the changeover.", requirements: ["Keep one boiler online at all times"], workPerformed: ["Staged removal of two boilers", "New venting", "Controls integration"], equipment: ["Condensing boilers (demo)"], constraints: ["Freight elevator access only after 6 pm"], outcome: "Demonstration outcome text — the real template only publishes confirmed results.", images: [img("/site/images/plant-room.jpg", "Illustration of a replaced boiler plant room (demonstration)")], services: ["boiler-replacement"], testimonial: "demo-property-manager", publishedOn: d });
w("content/articles/boiler-replacement-checklist.json", { slug: "boiler-replacement-checklist", status: "published", verification: V, seo: seo("Commercial Boiler Replacement Planning Checklist (Demo)", "DEMONSTRATION article showing the article template with related services, FAQs and structured data."), updatedOn: d, title: "Commercial boiler replacement planning checklist (demo)", excerpt: "Demonstration article: what to gather before asking for a commercial boiler replacement quote.", body: "## Before you call\n\nDemonstration body text. Gather the **nameplate details**, recent service records and the building's heating load.\n\n## Questions to ask\n\n- Can the work be staged?\n- What venting changes are needed?\n\n| Item | Why it matters |\n| --- | --- |\n| Nameplate photo | Confirms capacity |\n| Access route | Affects rigging |\n\nRead more about our [boiler replacement service](/services/boiler-replacement).", publishedOn: d, relatedServices: ["boiler-replacement"], faqs: [] });
w("content/faqs/service-area.json", { id: "service-area", status: "published", verification: V, question: "Which areas does Harbourline serve?", answer: "Demonstration answer: Sampleton and Example County.", topics: [], order: 1 });
w("content/faqs/emergency-calls.json", { id: "emergency-calls", status: "published", verification: V, question: "Do you take emergency calls?", answer: "Demonstration answer: this demo business does not offer emergency service, so the emergency module is disabled.", topics: ["boiler-replacement"], order: 2 });
w("content/testimonials/demo-property-manager.json", { id: "demo-property-manager", status: "published", verification: V, quote: "DEMONSTRATION TESTIMONIAL — not a real customer. Shows how a permitted testimonial renders.", role: "Property manager (fictitious)", services: ["boiler-replacement"] });
w("content/landing-pages/boiler-replacement-property-managers.json", { slug: "boiler-replacement-property-managers", status: "published", verification: V, seo: { title: "Boiler Replacement for Property Managers (Demo Campaign)", description: "DEMONSTRATION campaign landing page: focused message, one form, campaign tracking and noindex by default.", noindex: true }, updatedOn: d, campaignId: "demo_boiler_pm_q1", channel: "google-ads", targetService: "boiler-replacement", audience: "Commercial property managers", headline: "Replace a failing boiler without cold units (demo)", problem: "An ageing boiler and tenants who can't lose heat.", valueProposition: "Staged replacements that keep the building heated (demonstration).", benefits: [{ title: "Staged changeover", body: "One unit stays online." }, { title: "Written scope", body: "Fixed scope before work begins." }], proof: { testimonials: ["demo-property-manager"], projects: ["office-tower-boiler"] }, faqs: [{ question: "How quickly can you visit the site?", answer: "Demonstration answer: usually within a week." }], form: { formType: "assessment", submitLabel: "Request a site assessment" }, showPhone: true, variant: "a" });
console.log("demo site pack written");
