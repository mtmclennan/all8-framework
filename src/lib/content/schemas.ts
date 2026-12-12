import { z } from "zod";

import { VerificationSchema } from "../site/schema.ts";

/**
 * Content schemas shared by every content provider (repository JSON today,
 * Sanity or another CMS later). Providers must return objects that pass
 * these schemas; templates only ever see validated data.
 */

export const SlugSchema = z
  .string()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase words separated by single hyphens");

export const StatusSchema = z.enum(["draft", "published", "archived"]);
export type ContentStatus = z.infer<typeof StatusSchema>;

export const ImageSchema = z.object({
  src: z.string().startsWith("/", "Use a site-relative path such as /site/images/x.webp"),
  alt: z.string().min(5, "Describe the image; use a real description, not a filename"),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Photographs of real work must be cleared for use by the business. */
  rightsCleared: z.boolean().default(false),
  caption: z.string().optional(),
});
export type Image = z.infer<typeof ImageSchema>;

export const SeoSchema = z.object({
  title: z.string().min(10).max(70),
  description: z.string().min(50).max(170),
  ogImage: z.string().optional(),
  noindex: z.boolean().default(false),
  canonicalPath: z.string().startsWith("/").optional(),
});

export const QaSchema = z.object({
  question: z.string().min(8).max(200),
  /** First sentence should answer directly; more context may follow. Markdown allowed. */
  answer: z.string().min(20),
});
export type Qa = z.infer<typeof QaSchema>;

const Ref = (kind: string) => z.string().describe(`slug or id of a ${kind}`);

const base = {
  slug: SlugSchema,
  status: StatusSchema,
  /** Claims in this entry and where they came from. */
  verification: VerificationSchema,
  seo: SeoSchema,
  updatedOn: z.iso.date(),
};

const Titled = z.object({ title: z.string().min(2), body: z.string().min(10) });

export const ServiceSchema = z.object({
  ...base,
  name: z.string().min(2),
  category: z.string().optional(),
  /** Who searches for this and why — internal, guides writing, not rendered. */
  intent: z.object({ audience: z.string(), searchIntent: z.string() }),
  h1: z.string().min(5),
  /** Direct answer: what it is, who it suits, where it's available. 1–3 sentences. */
  intro: z.string().min(40),
  summary: z.string().optional(),
  /** "Right for you if…" — 2–5 short statements shown on the first screen. */
  fit: z.array(z.string().min(5).max(140)).max(5).default([]),
  ctaId: z.string().optional(),
  /** Contextual CTA label, e.g. "Request a decommissioning quote". */
  ctaLabel: z.string().min(4).max(50).optional(),
  /** Optional section order for this page (defaults to the framework order). Omit a key to hide that section. */
  sections: z.array(z.enum(["summary", "problems", "capabilities", "scope", "applications", "photos", "process", "qualifications", "outcomes", "projects", "testimonials", "cost", "coverage", "faq", "request", "related"])).optional(),
  heroImage: ImageSchema.optional(),
  gallery: z.array(ImageSchema).default([]),
  problems: z.array(Titled).default([]),
  capabilities: z.array(Titled).default([]),
  included: z.array(z.string()).default([]),
  notIncluded: z.array(z.string()).default([]),
  methods: z.array(z.string()).default([]),
  applications: z.array(z.string()).default([]),
  process: z.array(Titled).default([]),
  qualifications: z.array(z.object({ text: z.string(), verification: VerificationSchema })).default([]),
  outcomes: z.array(z.string()).default([]),
  costFactors: z.array(z.string()).default([]),
  durationFactors: z.array(z.string()).default([]),
  quoteChecklist: z.array(z.string()).default([]),
  faqs: z.array(QaSchema).default([]),
  industries: z.array(Ref("industry")).default([]),
  locations: z.array(Ref("location")).default([]),
  projects: z.array(Ref("project")).default([]),
  testimonials: z.array(Ref("testimonial")).default([]),
  related: z.array(Ref("service")).default([]),
  order: z.number().default(100),
});
export type Service = z.infer<typeof ServiceSchema>;

export const IndustrySchema = z.object({
  ...base,
  name: z.string(),
  h1: z.string(),
  intro: z.string().min(40),
  challenges: z.array(Titled).default([]),
  services: z.array(Ref("service")).default([]),
  projects: z.array(Ref("project")).default([]),
  faqs: z.array(QaSchema).default([]),
  order: z.number().default(100),
});
export type Industry = z.infer<typeof IndustrySchema>;

export const LocationSchema = z.object({
  ...base,
  name: z.string(),
  h1: z.string(),
  intro: z.string().min(40),
  /**
   * Original, location-specific information (site access, local projects,
   * regional considerations). Required and substantial so location pages
   * cannot be city-name swaps. See docs/content/locations.md.
   */
  localDetails: z.string().min(300, "Location pages need genuinely local information (300+ characters)"),
  region: z.object({ name: z.string(), type: z.enum(["City", "State", "AdministrativeArea"]) }),
  services: z.array(Ref("service")).default([]),
  projects: z.array(Ref("project")).default([]),
  faqs: z.array(QaSchema).default([]),
});
export type Location = z.infer<typeof LocationSchema>;

export const ProjectSchema = z.object({
  ...base,
  title: z.string(),
  summary: z.string().min(40),
  industry: Ref("industry").optional(),
  /** Only set when the customer authorized disclosing it. */
  locationDisclosed: z.string().optional(),
  challenge: z.string(),
  requirements: z.array(z.string()).default([]),
  workPerformed: z.array(z.string()).min(1),
  equipment: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
  outcome: z.string(),
  images: z.array(ImageSchema).default([]),
  services: z.array(Ref("service")).default([]),
  testimonial: Ref("testimonial").optional(),
  completedOn: z.iso.date().optional(),
  publishedOn: z.iso.date(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ArticleSchema = z.object({
  ...base,
  title: z.string(),
  excerpt: z.string().min(40).max(300),
  body: z.string().min(200),
  heroImage: ImageSchema.optional(),
  author: Ref("team member").optional(),
  publishedOn: z.iso.date(),
  relatedServices: z.array(Ref("service")).default([]),
  faqs: z.array(QaSchema).default([]),
});
export type Article = z.infer<typeof ArticleSchema>;

export const FaqEntrySchema = z.object({
  id: SlugSchema,
  status: StatusSchema,
  verification: VerificationSchema,
  question: QaSchema.shape.question,
  answer: QaSchema.shape.answer,
  topics: z.array(z.string()).default([]),
  showOnFaqPage: z.boolean().default(true),
  order: z.number().default(100),
});
export type FaqEntry = z.infer<typeof FaqEntrySchema>;

export const TestimonialSchema = z.object({
  id: SlugSchema,
  status: StatusSchema,
  /** Testimonials must be confirmed with written permission to publish. */
  verification: VerificationSchema,
  quote: z.string().min(10),
  name: z.string().optional(),
  role: z.string().optional(),
  company: z.string().optional(),
  locality: z.string().optional(),
  services: z.array(Ref("service")).default([]),
});
export type Testimonial = z.infer<typeof TestimonialSchema>;

export const TeamMemberSchema = z.object({
  id: SlugSchema,
  status: StatusSchema,
  verification: VerificationSchema,
  name: z.string(),
  role: z.string(),
  bio: z.string().optional(),
  image: ImageSchema.optional(),
});
export type TeamMember = z.infer<typeof TeamMemberSchema>;

export const LandingPageSchema = z.object({
  ...base,
  /** Campaign pages default to noindex (still crawlable, excluded from the sitemap). Set false only for unique, lasting pages. */
  seo: SeoSchema.extend({ noindex: z.boolean().default(true) }),
  campaignId: z.string().regex(/^[a-z0-9_-]+$/),
  channel: z.enum(["google-ads", "microsoft-ads", "linkedin", "social", "email", "direct", "referral", "other"]),
  targetService: Ref("service").optional(),
  audience: z.string(),
  headline: z.string().min(8).max(90),
  problem: z.string(),
  valueProposition: z.string(),
  heroImage: ImageSchema.optional(),
  benefits: z.array(Titled).min(1).max(6),
  proof: z.object({ testimonials: z.array(z.string()).default([]), projects: z.array(z.string()).default([]) }).default({ testimonials: [], projects: [] }),
  faqs: z.array(QaSchema).max(6).default([]),
  form: z.object({
    formType: z.enum(["quote", "assessment", "contact", "callback", "equipment-sale", "equipment-purchase", "rental"]),
    submitLabel: z.string(),
  }),
  showPhone: z.boolean().default(true),
  variant: z.string().regex(/^[a-z0-9-]{1,40}$/).default("a"),
  /**
   * Variant testing on a static site: each variant is its own page (own slug)
   * sharing an experiment id; the ad platform splits traffic between the URLs.
   * Every lead records campaignId + landing page + variant + experiment.
   */
  experiment: z.object({ id: z.string().regex(/^[a-z0-9_-]{2,100}$/), hypothesis: z.string().max(300).optional() }).optional(),
  crmRoute: z.string().optional(),
});
export type LandingPage = z.infer<typeof LandingPageSchema>;

export const PageCopySchema = z.object({
  /** Claims in home/about copy need confirmation like any other content. */
  verification: VerificationSchema,
  home: z.object({
    seo: SeoSchema,
    h1: z.string(),
    lede: z.string(),
    heroImage: ImageSchema.optional(),
    problems: z.array(Titled).default([]),
    reasons: z.array(Titled).default([]),
    process: z.array(Titled).default([]),
    finalCta: z.object({ heading: z.string(), body: z.string() }),
  }),
  about: z.object({ seo: SeoSchema, h1: z.string(), body: z.string() }).optional(),
  contact: z.object({ seo: SeoSchema, h1: z.string(), intro: z.string() }),
  quote: z.object({ seo: SeoSchema, h1: z.string(), intro: z.string(), nextSteps: z.array(z.string()).default([]) }),
});
export type PageCopy = z.infer<typeof PageCopySchema>;

export const CollectionSchemas = {
  services: ServiceSchema,
  industries: IndustrySchema,
  locations: LocationSchema,
  projects: ProjectSchema,
  articles: ArticleSchema,
  faqs: FaqEntrySchema,
  testimonials: TestimonialSchema,
  team: TeamMemberSchema,
  "landing-pages": LandingPageSchema,
} as const;
export type CollectionName = keyof typeof CollectionSchemas;
export type CollectionItem<C extends CollectionName> = z.infer<(typeof CollectionSchemas)[C]>;
