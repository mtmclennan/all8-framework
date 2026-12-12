# CLAUDE.md — ALL8 Service Business Framework

You are working in a website built on the ALL8 framework. Read this whole file before changing anything.

## What lives where

| Path | What it is | Who edits it |
|---|---|---|
| `sites/<id>/site.json` | Business facts, navigation, features, analytics, form options | Content work (with verification) |
| `sites/<id>/content/**.json` | Services, industries, locations, projects, articles, FAQs, testimonials, team, landing pages, page copy | Content work |
| `sites/<id>/content/legal/*.md` | Privacy and accessibility pages | Business approval required |
| `sites/<id>/public/` | Images and brand files, served at `/site/...` | Content work |
| `sites/<id>/theme.css` | Colour and font tokens | Design work (approval required) |
| `sites/<id>/redirects.json` | Old URL → new URL (301) and removed URLs (410) | SEO work |
| `sites/<id>/deploy.json` | Worker name, D1/rate-limit ids, notification addresses, hosts | Developers (approval required) |
| `sites/<id>/TRACKING.md` | Generated GTM/ads setup spec (`npm run tracking:spec`) | Generated — don't edit |
| `src/**` | Framework: templates, components, SEO, analytics, forms | Developers only |
| `worker/**` | Lead intake, delivery, retries | Developers only |

**Routine content work never touches `src/` or `worker/`.** If a content task seems to need a code change, stop and say so.

## Non-negotiable rules

1. **Never invent business facts.** No years in business, certifications, insurance, customer counts, ratings, prices, results, testimonials or locations that the business has not supplied. If information is missing, leave the field out and list it as an open question.
2. **Every entry carries `verification`.** Use `"unverified"` for anything you drafted, `"public-source"` for facts copied from the business's own public material (name the page in `source`), and `"confirmed"` only when the business confirmed it in writing — record who and when in `note`. Never set `confirmed` yourself on the basis of your own reasoning.
3. **New content starts as `"status": "draft"`.** A person publishes it. Production builds refuse published content that is not confirmed.
4. **AI-written testimonials, credentials and technical claims are never published.** Testimonials need written permission from the customer.
5. Location pages need genuinely local information (`localDetails`, 300+ characters, about that place). Never make city-name-swap pages.
6. Do not add structured data types, FAQ markup or review markup to "help rankings".
7. Do not change URLs of published pages without adding a redirect in `redirects.json`. Never redirect a removed page to the homepage; use the closest relevant page or list it under `gone`.
8. Never put credentials, real customer data or personal information in content, fixtures, examples or these instruction files.
9. Do not deploy, change DNS, create cloud resources, connect live systems or spend money. Prepare the change and ask.
10. **Leave framework files alone in a customer repository** (`framework.manifest.json` lists them). Local edits block upgrades; framework changes are made in the template and released.
11. **Lead data is personal data.** Output of `npm run ops -- show/export` never goes into the repository, chat transcripts or tickets.

## How to check your work

```bash
SITE_ID=<id> npm run validate:content          # schema, references, media, verification, claims
SITE_ID=<id> DEPLOYMENT_ENV=preview npm run build  # full build + postbuild link/SEO checks
npm test && npm run typecheck && npm run lint  # framework changes only
```

`validate:content` must report 0 errors. A preview build must finish with `[postbuild] … 0 error(s)`. Report the actual output, not an expectation.

## Workflows

Step-by-step guides live in `docs/workflows/`:
**write-conversion-content (read first)** · service page · landing page · project case study · FAQ · business information · images · improving content · industry page · location page · technical SEO review.

## Configuration without code

- **Forms:** `site.json → forms.definitions.<formType>` switches standard fields (hidden/optional/required), adds up to 8 custom fields, sets labels. The Worker enforces the same rules.
- **Layout:** `site.json → layout` — `hero` (split/stacked/band), `cards` (bordered/elevated/flat), `headerStyle` (light/dark), `homeSections` order. Service pages accept `sections` (order/hide), `fit`, `ctaLabel`.
- **Images:** drop originals in `sites/<id>/public/images/`; WebP variants, srcset, social images and favicons are generated at build.
- **Acknowledgment email:** `site.json → forms.acknowledgment` (wording must be confirmed) + `"email:ack"` in deploy.json destinations.
- **Privacy:** `site.json → privacy` (model, Google Consent Mode, consent expiry, GPC, region preset). Changing it needs the business's decision (docs/privacy.md).
- **Uploads:** `site.json → uploads.mode` — `disabled` (default) / `images` / `documents` (needs an approved scanner). See docs/uploads.md.

## Writing standards

- Answer first: the opening sentence of a page or answer says plainly what, for whom and where.
- Specific beats impressive. "Removes ferrous and non-ferrous scrap" beats "comprehensive solutions".
- No "Welcome to our website", "industry leader", "trusted partner", fake urgency or unsupported superlatives.
- Canadian spelling for Canadian businesses (`locale` in site.json).
- SEO titles 10–70 characters, unique; descriptions 50–170 characters. Do not stuff keywords.
- Image `alt` describes what the photo shows. Photos of real work need `rightsCleared: true` only after the business confirms it owns or may use them.

## Architecture in one paragraph

Next.js (App Router, TypeScript strict) renders every public page to static HTML at build time from the selected site pack (`SITE_ID`). Cloudflare Workers Static Assets serves the HTML; a small Worker handles `/api/leads`, stores every inquiry in D1 before acknowledging it, and delivers notifications/CRM updates from an outbox with retries. Details: `ARCHITECTURE.md`. Decisions and their reasons: `DECISIONS.md`.
