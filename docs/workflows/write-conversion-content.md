# Writing conversion-focused content (for people and AI assistants)

Use this for any page, section, FAQ or landing page. Goal: a buyer can tell within seconds **what this is, whether it fits them, where it's available and how to start** — and search engines and AI answer engines can quote it accurately.

## 1. Before writing: gather, don't guess
Collect from the business (or its own published material): what exactly is done, for whom, where, how the process works, what affects cost and timing, what to send for a quote, real projects, permitted testimonials, confirmed credentials. Every gap becomes a question for the business — never filler.

## 2. Page shape
| Element | Rule | Example |
|---|---|---|
| `h1` | The job in the customer's words, not a slogan | "Industrial plant and facility decommissioning" |
| `intro` | 1–3 sentences: what, who, where. Quotable on its own | "Example Mechanical replaces commercial boilers in Sampleton and Example County, from survey to commissioning." |
| `fit` | 2–5 "Right for you if…" statements | "You are retooling, downsizing, relocating or closing a facility" |
| `ctaLabel` | Specific action, not "Submit" or "Learn more" | "Request a decommissioning quote" |
| Sections | Only those you can fill with real information | Leave `capabilities` empty rather than inventing it |
| `quoteChecklist` | What to include so the first reply is useful | "Equipment list or photos" |
| `faqs` | Real buyer questions; answer in the first sentence | "How long does it take? It depends on… typically…" (only with confirmed ranges) |

## 3. Answer-first writing (SEO, AEO, GEO)
- Lead each section and each answer with the direct answer; add context after.
- Use the words buyers search ("machinery moving", "plant decommissioning"), consistently. One topic per page.
- State specifics: equipment types, methods, scope boundaries, regions, conditions. Specifics are what get cited.
- Prefer lists and tables for scope, steps and comparisons.
- Name entities clearly (business name, service, place) so a sentence makes sense when quoted alone.
- Link related services, projects and industries with descriptive anchor text.

## 4. Proof
Use only: confirmed credentials (site.json), permitted testimonials, real projects with authorized photos, and facts the business supplied. Place proof next to the action it supports.

## 5. Organic page vs campaign landing page
| | Service page (organic) | Landing page (campaign) |
|---|---|---|
| Purpose | Rank, inform, convert | Convert one campaign's traffic |
| Navigation | Full site | Logo, phone, privacy only |
| Indexing | Indexed | `noindex` by default |
| Content | Complete answer, FAQs, related links | One problem, one promise, proof, short FAQ, one form |
| Headline | The service, in search language | Mirrors the ad's message |

## 6. Never
Invented numbers, years, certifications, insurance, results, testimonials, prices or locations · "industry leader", "best", "guaranteed", fake urgency · doorway/location pages that only swap a city name · keyword stuffing · AI filler ("seamless", "cutting-edge", "one-stop shop").

The validator flags many of these automatically (`src/lib/content/claims.ts`). A flag means: remove it, or get it confirmed and record the source.

## 7. Prompt template for an AI assistant
> Using CLAUDE.md and docs/workflows/write-conversion-content.md, create a draft service page `<slug>` for `<business>` from ONLY these facts: `<paste facts>`. Leave out anything not supplied and list missing information as questions in `verification.note`. Set status "draft" and verification "unverified". Then run validate:content and a preview build and report the output.
