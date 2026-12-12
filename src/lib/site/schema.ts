import { z } from "zod";

import { AckTemplateSchema, FormDefinitionsSchema } from "../forms/definitions.ts";

/**
 * Business configuration schema.
 *
 * Every published business fact carries a verification state. Production
 * builds refuse to publish anything that is not `confirmed` (see
 * `assertPublishable`). This is how the framework enforces "only verified
 * business information in production" instead of relying on discipline.
 */

export const VerificationSchema = z.object({
  /**
   * confirmed     – the business owner confirmed it in writing.
   * public-source – copied from the business's own public material; needs confirmation.
   * unverified    – placeholder or assumption; never publishable.
   */
  status: z.enum(["confirmed", "public-source", "unverified"]),
  source: z.string().min(1),
  checkedOn: z.iso.date().optional(),
  note: z.string().optional(),
});
export type Verification = z.infer<typeof VerificationSchema>;

/** Wrap a value so it travels with its provenance. */
export const verified = <T extends z.ZodType>(value: T) =>
  z.object({ value, verification: VerificationSchema });

const PhoneSchema = z.object({
  label: z.string(),
  /** E.164, e.g. +18003470471 */
  e164: z.string().regex(/^\+[1-9]\d{6,14}$/, "Use E.164 format, e.g. +18005551234"),
  display: z.string(),
  primary: z.boolean().default(false),
});

const AddressSchema = z.object({
  label: z.string(),
  streetAddress: z.string(),
  addressLocality: z.string(),
  addressRegion: z.string(),
  postalCode: z.string(),
  addressCountry: z.string().length(2),
  /** false = office not open to customers; the street address is never shown. */
  public: z.boolean(),
  geo: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
});

const HoursSchema = z.object({
  dayOfWeek: z.array(z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])).min(1),
  opens: z.string().regex(/^\d{2}:\d{2}$/),
  closes: z.string().regex(/^\d{2}:\d{2}$/),
});

const CtaSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  label: z.string().min(2),
  href: z.string(),
  kind: z.enum(["quote", "call", "contact", "assessment", "callback", "external", "download"]),
});

export const FeatureKeys = [
  "services",
  "industries",
  "projects",
  "locations",
  "articles",
  "faq",
  "landingPages",
  "careers",
  "equipmentRentals",
  "equipmentSales",
  "surplusPurchasing",
  "emergencyServices",
] as const;
export type FeatureKey = (typeof FeatureKeys)[number];

export const SiteConfigSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    /** Demonstration sites can never be deployed to production. */
    demo: z.boolean().default(false),
    legalName: verified(z.string()),
    publicName: z.string(),
    tagline: z.string().optional(),
    description: z.string().min(50).max(300),
    canonicalOrigin: z
      .url()
      .refine((u) => {
        const url = new URL(u);
        return url.protocol === "https:" && url.pathname === "/" && !url.search && !url.hash;
      }, "Must be an https origin with no path, e.g. https://www.example.com"),
    locale: z.string().default("en-CA"),
    language: z.string().default("en"),
    brand: z.object({
      logo: z.object({ src: z.string(), width: z.number(), height: z.number(), alt: z.string() }),
      logoOnDark: z.object({ src: z.string(), width: z.number(), height: z.number(), alt: z.string() }).optional(),
      /** Square source (SVG, or PNG ≥ 512px) for favicons and app icons. Defaults to the logo. */
      icon: z.string().optional(),
      themeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      /** Background colour for generated social images and app icons. */
      ogBackground: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      defaultOgImage: z.string(),
    }),
    schemaType: z.string().default("LocalBusiness"),
    contact: z.object({
      phones: verified(z.array(PhoneSchema)),
      emails: verified(z.array(z.object({ label: z.string(), address: z.email(), primary: z.boolean().default(false) }))),
      addresses: verified(z.array(AddressSchema)),
      hours: verified(z.array(HoursSchema)).optional(),
    }),
    serviceArea: verified(
      z.object({
        summary: z.string(),
        regions: z.array(z.object({ name: z.string(), type: z.enum(["City", "State", "Country", "AdministrativeArea"]) })),
      }),
    ).optional(),
    sameAs: verified(z.array(z.url())).optional(),
    googleBusinessProfileUrl: verified(z.url()).optional(),
    foundingYear: verified(z.number().int().min(1800)).optional(),
    credentials: z
      .array(z.object({ name: z.string(), kind: z.enum(["certification", "insurance", "association", "license", "safety"]), detail: z.string().optional(), verification: VerificationSchema }))
      .default([]),
    storefronts: z
      .array(z.object({ id: z.string(), name: z.string(), url: z.url(), description: z.string(), verification: VerificationSchema }))
      .default([]),
    conversion: z.object({
      primary: CtaSchema,
      secondary: CtaSchema.optional(),
      phoneCtaLabel: z.string().default("Call"),
      stickyMobileBar: z.boolean().default(true),
    }),
    navigation: z.object({
      main: z.array(z.object({ label: z.string(), href: z.string() })),
      footer: z.array(z.object({ title: z.string(), links: z.array(z.object({ label: z.string(), href: z.string() })) })),
    }),
    features: z.partialRecord(z.enum(FeatureKeys), z.boolean()).default({}),
    seo: z.object({
      titleTemplate: z.string().includes("%s"),
      searchVerification: z.object({ google: z.string().optional(), bing: z.string().optional() }).default({}),
      /** search crawlers (Bingbot, OAI-SearchBot…) vs training crawlers (GPTBot, Google-Extended…) */
      aiCrawlers: z.object({ allowSearch: z.boolean(), allowTraining: z.boolean() }),
      llmsTxt: z.boolean().default(false),
      /** FAQPage markup. Off by default: Google limits FAQ rich results to authoritative government/health sites. */
      faqStructuredData: z.boolean().default(false),
    }),
    /**
     * Privacy and consent. Categories: essential (always on), analytics,
     * advertising, attribution (storing/forwarding campaign identifiers).
     * Presets set sensible defaults for a region; they are a starting point,
     * not a guarantee of legal compliance (see docs/privacy.md).
     */
    privacy: z
      .object({
        model: z.enum(["opt-in", "notice"]).default("opt-in"),
        /** basic: no Google tags load before consent. advanced: tags load with denied defaults (cookieless pings). */
        googleConsentMode: z.enum(["basic", "advanced"]).default("basic"),
        consentMaxAgeDays: z.number().int().min(30).max(395).default(365),
        respectGpc: z.boolean().default(true),
        jurisdictionPreset: z.enum(["ca-on", "ca-qc", "us-general", "eu-uk", "custom"]).default("custom"),
      })
      .default({ model: "opt-in", googleConsentMode: "basic", consentMaxAgeDays: 365, respectGpc: true, jurisdictionPreset: "custom" }),
    analytics: z.object({
      gtmContainerId: z.string().regex(/^GTM-[A-Z0-9]+$/).optional(),
      ga4MeasurementId: z.string().regex(/^G-[A-Z0-9]+$/).optional(),
      attributionStorageDays: z.number().int().min(0).max(90).default(30),
      /**
       * Advertising IDs. Tags themselves are configured in GTM (one place);
       * these values feed the generated tracking specification and validation.
       */
      ads: z
        .object({
          googleAds: z.object({ conversionId: z.string().regex(/^AW-\d{6,12}$/), leadLabel: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/).optional(), quoteLabel: z.string().regex(/^[A-Za-z0-9_-]{6,40}$/).optional() }).optional(),
          microsoftUetTagId: z.string().regex(/^\d{5,12}$/).optional(),
          linkedinPartnerId: z.string().regex(/^\d{4,12}$/).optional(),
          metaPixelId: z.string().regex(/^\d{10,20}$/).optional(),
        })
        .default({}),
    }),
    forms: z.object({
      endpoint: z.string().default("/api/leads"),
      /** Shown on every form beside the submit button. */
      privacyNote: z.string(),
      services: z.array(z.object({ value: z.string(), label: z.string() })).default([]),
      /** Per-form-type field configuration (see src/lib/forms/definitions.ts). */
      definitions: FormDefinitionsSchema,
      /** Optional customer acknowledgment email; wording must be confirmed before production. */
      acknowledgment: AckTemplateSchema.extend({ verification: VerificationSchema }).optional(),
    }),
    /**
     * Uploads on forms. "disabled" (default) ships no upload code at all.
     * "images": re-encoded photos. "documents": also PDFs, held in quarantine
     * until a malware scanner clears them (production refuses documents
     * without a scanner).
     */
    uploads: z
      .object({
        mode: z.enum(["disabled", "images", "documents"]).default("disabled"),
        maxFiles: z.number().int().min(1).max(10).default(5),
        maxMb: z.number().int().min(1).max(25).default(10),
        maxMegapixels: z.number().int().min(1).max(100).default(40),
      })
      .default({ mode: "disabled", maxFiles: 5, maxMb: 10, maxMegapixels: 40 }),
    /** Design variation without code: layout choices per site. */
    layout: z
      .object({
        hero: z.enum(["split", "stacked", "band"]).default("split"),
        cards: z.enum(["bordered", "elevated", "flat"]).default("bordered"),
        headerStyle: z.enum(["light", "dark"]).default("light"),
        /** Homepage section order; omit a key to hide that section. */
        homeSections: z.array(z.enum(["services", "problems", "proof", "projects", "industries", "reasons", "process", "testimonials", "faq", "coverage"])).optional(),
      })
      .default({ hero: "split", cards: "bordered", headerStyle: "light" }),
    legal: z.object({
      privacyContactEmail: z.email(),
      privacyPolicyUpdated: z.iso.date().optional(),
      jurisdiction: z.string(),
    }),
  })
  .superRefine((cfg, ctx) => {
    const host = new URL(cfg.canonicalOrigin).hostname;
    if (cfg.demo && !host.endsWith(".invalid") && !host.endsWith(".example") && !host.endsWith(".test")) {
      ctx.addIssue({ code: "custom", path: ["canonicalOrigin"], message: "Demo sites must use a reserved .example/.test/.invalid host." });
    }
    const pv = cfg.privacy;
    if ((pv.jurisdictionPreset === "eu-uk" || pv.jurisdictionPreset === "ca-qc") && (pv.model !== "opt-in" || pv.googleConsentMode !== "basic")) {
      ctx.addIssue({ code: "custom", path: ["privacy"], message: `The ${pv.jurisdictionPreset} preset requires model "opt-in" and googleConsentMode "basic".` });
    }
    if (pv.jurisdictionPreset === "eu-uk" && pv.consentMaxAgeDays > 395) ctx.addIssue({ code: "custom", path: ["privacy", "consentMaxAgeDays"], message: "Keep consent age ≤ 13 months for eu-uk." });
    const ads = cfg.analytics.ads;
    if ((ads.googleAds || ads.microsoftUetTagId || ads.linkedinPartnerId || ads.metaPixelId) && !cfg.analytics.gtmContainerId) {
      ctx.addIssue({ code: "custom", path: ["analytics", "ads"], message: "Advertising IDs require analytics.gtmContainerId (tags are deployed through GTM)." });
    }
    if (ads.googleAds && !ads.googleAds.leadLabel) {
      ctx.addIssue({ code: "custom", path: ["analytics", "ads", "googleAds", "leadLabel"], message: "Set the Google Ads conversion label for generate_lead." });
    }
    const formUsesUploads = Object.entries(cfg.forms.definitions).filter(([, d]) => d?.fields?.uploads && d.fields.uploads !== "hidden").map(([k]) => k);
    if (formUsesUploads.length && cfg.uploads.mode === "disabled") {
      ctx.addIssue({ code: "custom", path: ["forms", "definitions"], message: `Forms ${formUsesUploads.join(", ")} enable uploads but uploads.mode is "disabled".` });
    }
    const serviceValues = cfg.forms.services.map((s) => s.value);
    if (new Set(serviceValues).size !== serviceValues.length) ctx.addIssue({ code: "custom", path: ["forms", "services"], message: "Service option values must be unique." });
    if (cfg.contact.phones.value.filter((p) => p.primary).length > 1) {
      ctx.addIssue({ code: "custom", path: ["contact", "phones"], message: "Only one phone can be primary." });
    }
  });

export type SiteConfig = z.infer<typeof SiteConfigSchema>;
export type Cta = z.infer<typeof CtaSchema>;
