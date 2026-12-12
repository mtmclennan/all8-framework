# Architecture

## Shape

```
sites/<id>/            ← customer layer (data only)
  site.json            business facts + verification, nav, features, analytics, forms
  theme.css            design tokens (Tailwind @theme)
  redirects.json       301s and 410s
  content/             JSON collections + pages.json + legal/*.md
  public/              images, brand files → served at /site/*

src/                   ← framework (never customer-specific)
  app/                 routes: (site) full chrome, (campaign) minimal chrome, sitemap, robots, llms.txt
  templates/           ServicePage, DetailPages (industry/location/project/article), LandingPage, IndexPage
  components/          layout, sections, content, conversion, forms, seo, analytics
  lib/site/            schema (zod), accessors, module/route gating, legal docs
  lib/content/         collection schemas, repository provider, cross-entry validator
  lib/seo/             metadata builder, sitemap entries, robots policy
  lib/schema/          JSON-LD entity graph (pure)
  lib/forms/           lead submission contract shared with the Worker (core.ts is zod-free for the browser)
  lib/analytics/       event taxonomy, PII scrubber, consent categories + Consent Mode, pre-paint notice script
  lib/ops/             SQL for the ops CLI (status, replay, export, reconcile)
  lib/attribution/     consent-aware first/last-touch capture

worker/                ← Cloudflare Worker: /api/leads, outbox delivery, retention purge
  src/pipeline.ts      validation → spam → durable insert → ack → background delivery
  src/store.ts         D1 store (+ in-memory store for tests)
  src/adapters/        Brevo (internal notification, customer acknowledgment), signed webhook, log (non-production only)
  src/uploads.ts       upload modes (disabled/images/documents), private R2, quarantine, signed expiring links
  src/images.ts        header parsing + pixel limits before decode; re-encode via Images binding; metadata strip
  src/scanner.ts       pluggable document scanner interface (HTTP contract)
  src/turnstile.ts     siteverify; test keys refused and hostname checked in production
  migrations/          D1 schema (0003: idempotency keys, provider refs, attempt history)

  lib/deploy/           deploy.json schema → wrangler config; preflight; runtime config validator (shared with Worker)
  lib/forms/definitions configurable form fields, enforced in browser and Worker; acknowledgment template
  lib/content/claims.ts claims linter (superlatives, guarantees, unsourced numbers, urgency, filler)

scripts/               prepare-site, media (images/OG/icons), validate-content, postbuild (prune + verify),
                       deploy-config, preflight, tracking-spec, content-guard, new-site, demo generator,
                       ops (lead operations), framework (init/status/upgrade), release-check
framework.manifest.json  which paths the framework owns (replaced on upgrade) vs the customer
tests/                 vitest: schema, pipeline, adapters, analytics, attribution, SEO, content, theme contrast
```

## Site pack files

| File | Purpose |
|---|---|
| `site.json` | Facts + verification, brand (logo, square icon), navigation, features, layout, analytics/ads IDs, forms (definitions, acknowledgment) |
| `deploy.json` | Worker name, D1/rate-limit ids per target, hosts/routes, Turnstile site key, destinations, notification addresses, uploads bucket |
| `theme.css` | Colour/font tokens (contrast tested) |
| `redirects.json` | 301s and 410s |
| `content/` | JSON collections, pages.json, legal/*.md |
| `public/` | Original images (variants generated) and brand files |
| `TRACKING.md` | Generated GTM/ads specification |

## Request path

1. **Page request** → Cloudflare Workers Static Assets serves prebuilt HTML from the CDN. No Worker code runs (`run_worker_first` is limited to `/api/*`). `_redirects` handles 301s; `_headers` sets security headers and, on non-production deployments, `X-Robots-Tag: noindex`.
2. **Form submit** → browser validates with the zod-free mirror of the server rules (`lib/forms/core.ts`, kept identical by compile-time checks), POSTs JSON to `/api/leads` with a client-generated UUID.
3. **Worker** → origin check → size limit → honeypot → schema → rate limit → Turnstile → `INSERT` lead + outbox rows in one D1 batch (idempotent on UUID) → `200 {captured:true}`.
4. **Browser** → fires `generate_lead` (and `request_quote` for quotes) once per UUID, only after `captured:true`, then goes to `/thank-you`.
5. **Delivery** → `ctx.waitUntil` and a 10-minute cron run the outbox, **one row per claim**. A row is claimed atomically (`UPDATE … RETURNING`) under a 2-minute **lease** with a claim token, only when its delivery is about to start. Immediately before the provider call the runner re-verifies ownership and renews the lease (`renew`). The call itself is capped at 25 s, so a slow provider cannot outlive the lease in normal operation. Only the current token holder can record a result. Runs stop starting new rows after a time budget (20 s post-capture, 4 min cron). A crashed runner's row is reclaimed once its lease expires. Retries back off exponentially (12 attempts, cap 6 h), then the row is marked failed and an alert is sent. Delivery is at-least-once. Each outbox row has a stored UUID idempotency key, reused on every retry and sent to Brevo, which deduplicates repeats for 30 minutes. Every attempt is recorded in `outbox_attempts` with its outcome and provider message id. Operators use `npm run ops` (docs/operations.md).
6. **Configuration** → the Worker validates its configuration on every request (`src/lib/deploy/runtime.ts`). In production, a destination without credentials gets **no adapter**: its rows stay pending as `not_configured`, every captured lead triggers an alert, and delivery resumes once the secret is set. Simulated delivery cannot exist in production. `/api/health` reports status (details only with `HEALTH_TOKEN`).
7. **Uploads (optional, off by default)** → `/api/uploads` checks type by signature and pixel limits before decoding, re-encodes images (metadata removed) and stores them in a private R2 bucket under random keys bound to the submission. PDFs (documents mode) wait in quarantine until a scanner reports clean. The lead references upload ids, which the Worker verifies; notifications carry 14-day HMAC-signed links to ready files only. Orphaned uploads and uploads of purged leads are deleted by the cron. See docs/uploads.md.
8. **Alerts** → configuration problems and stale/failed deliveries post hourly to `ALERT_WEBHOOK_URL` (not via the email provider); `/api/health` returns 503 when deliveries are stale or failed, for an external uptime monitor.

## Deployment configuration

`sites/<id>/deploy.json` + `site.json` + `redirects.json` → `npm run deploy:config -- <target>` → `wrangler.generated.json` (never hand-edited, not committed). `npm run preflight -- <target> [--remote]` runs the content validator in production mode, deploy.json checks, the Worker's runtime validator over the generated vars, a build/site/env match check, and (with `--remote`) verifies every required secret exists.

## Content pipeline

`prepare-site` copies the selected pack's assets/theme and writes `_redirects`/`_headers` → `media` (WebP variants + srcset manifest, per-page 1200×630 PNG social images, favicon.ico/app icons/web manifest; cached in `.cache/`) → `validate-content` (schemas, references, media, publishability, legal, placeholders) → `next build` (static export) → `postbuild` (prune inactive-module outputs to avoid soft 404s; verify links, redirects, sitemap, metadata, JSON-LD, indexability).

Visibility: production shows only `published` entries; preview/development also show drafts with a review notice. Production builds **fail** if any published entry, business fact, image right or legal page is unconfirmed.

## Layout flexibility

Per site: `layout.hero` (split/stacked/band), `layout.cards` (bordered/elevated/flat), `layout.headerStyle` (light/dark), `layout.homeSections` (order/visibility), plus theme tokens and fonts. Per service page: `sections` (order/visibility), `fit`, `ctaLabel`. Organic service pages (full navigation, indexed, complete answer, on-page form, contextual sticky CTA) are structurally distinct from campaign landing pages (minimal chrome, noindex default, one form, variant attribution).

## Consent and attribution

Four categories: essential, analytics, advertising, campaign attribution (docs/privacy.md). Opt-in and Google Consent Mode *basic* by default: the GTM container is not requested until analytics or advertising is granted. Consent records are versioned and expire after `privacy.consentMaxAgeDays`. Global Privacy Control denies advertising and attribution. "Privacy choices" (footer, and campaign pages) reopens per-category controls at any time; withdrawal deletes stored attribution and first-party analytics/ads cookies. Without attribution consent nothing is stored, and click IDs and the anonymous id are stripped in the browser and again in the Worker. The notice is server-rendered; a small head script hides it before first paint when a valid decision exists.

## Modules

A module (services, industries, projects, locations, articles, faq, landingPages) is active only when its feature flag is on **and** it has visible content. Inactive modules produce no routes, nav links or sitemap entries.

## Swapping content sources

Templates read through `ContentProvider` (`src/lib/content/repository.ts`). A Sanity provider implements the same interface and returns schema-validated objects; templates do not change. Not yet implemented — see DECISIONS D-004.

## Environments

| | development | preview | production |
|---|---|---|---|
| Drafts visible | yes | yes | no |
| Indexable | no | no | yes |
| GTM loaded | no | only a separate test container (`preview.gtmContainerId`), after consent | yes (if configured), after consent |
| Lead delivery | simulated (log) | simulated; real email only to `TEST_RECIPIENTS` if `preview.liveEmail` | real |
| Turnstile | optional (test keys) | optional (test keys) | required; test keys refused; fails closed |
| Uploads | dev strip without Images binding | as production if bindings exist | Images binding required; documents need a scanner |
| Alerts | log only | webhook if configured (`[preview]` prefix) | webhook required |
