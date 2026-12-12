# Changelog

All notable changes to the ALL8 service-business framework. Versions follow UPGRADE_GUIDE.md (semver; 0.x minors may need config changes, always listed under "Required changes").

## 0.1.0-rc.2 — release candidate (awaiting live validation and approval)

Feature set frozen for 0.1.0. Changes since rc.1 are review fixes and release tooling only.

### Fixed / hardened
- **Delivery leases:** one outbox row per claim; ownership re-verified and lease renewed immediately before each provider call; provider calls capped at 25 s; per-run time budget. Regression tests cover slow providers, concurrent processors, expired leases, worker interruption, provider timeouts and the bounded duplicate case. Delivery remains at-least-once (D-034).
- **Framework upgrades:**
  - only annotated `vX.Y.Z` tags, with tag, commit SHA and VERSION verified and recorded;
  - clean working tree required; interrupted upgrades are journaled, and `framework abort` restores the last commit;
  - local edits are never folded into the new baseline;
  - collisions and deletions of locally edited files block;
  - customer-owned paths are protected in code;
  - downgrades are refused;
  - temporary clones are always removed (D-035).
- **GitHub workflows:**
  - pull-request validation runs without secrets;
  - preview deploys only from `main` or a manual run, serialized;
  - Cloudflare credentials only on the wrangler steps;
  - actions pinned to commit SHAs;
  - production deploy audits production dependencies (D-036).
- **Scanner:** requests signed over the file digest, timestamp and single-use id; verdicts must be signed; reference verifier and tests (D-037).
- **Ownership:** `framework init --ownership all8|customer|hybrid --owners …` generates CODEOWNERS and `.all8/ownership.json`; no hard-coded reviewer (D-038).
- **Release security:**
  - `.gitignore` covers secrets, local databases and lead exports;
  - `ops export` refuses git-trackable paths;
  - `release:check` also verifies ignore rules, action pinning, workflow permissions and that no pull-request workflow references secrets.
- Preflight reports secret-value-dependent checks as runtime warnings instead of false errors.

### Added (operations and validation tooling)
- `ops erase <leadId> --confirm <leadId>` for erasure requests.
- Runbooks:
  - docs/live-validation.md (Windows PowerShell) and docs/accessibility-test-script.md;
  - docs/github-setup.md (what each GitHub plan enforces);
  - docs/operations.md: backups/Time Travel, restore rehearsal, rollback, credential rotation, upgrade recovery, offboarding.
- Scripts: `live:check`, `brevo:probe`, `scripts/live-dev-config.mjs`, `scripts/js-weight.mjs`, `scripts/lh-summary.mjs`, `scripts/make-template-repo.sh` (clean-history template, D-039).

### Required changes
- None for site packs. Customer repositories initialised from rc.1 should add `.all8/ownership.json` and review `.github/CODEOWNERS` (docs/handover.md).

## 0.1.0 — first template release (contents of rc.1)

First version intended to be used as a private GitHub template for customer sites.

### Foundation (Milestones 1–2)
- Static-first Next.js 16 site generated from a site pack (`sites/<id>/`): services, industries, locations, projects, articles, FAQs, landing pages, legal pages, redirects and 410s, structured data, sitemaps, llms.txt, social images, favicons, responsive images.
- Production gate: builds refuse unconfirmed facts, placeholder assets, TODO markers and DRAFT legal pages.
- Cloudflare Worker: lead intake with D1 persistence before acknowledgment; outbox with leases, claim tokens, retries and alerting; internal notification, customer acknowledgment and webhook destinations; health endpoint; retention purge.
- Configurable forms (field toggles, custom fields) enforced on the server; landing-page variants and attribution; consent-aware analytics events; layout variants.

### Milestone 3: release readiness
- **Privacy:** four categories (essential, analytics, advertising, campaign attribution); opt-in default; Google Consent Mode *basic* default (no tag request before consent); configurable consent expiry; GPC; jurisdiction presets with minimums; identifiers stripped on the server when attribution consent is absent; the notice is server-rendered and hidden before paint for returning visitors.
- **Uploads:** `disabled` (default) / `images` (signature check, pixel limits before decode, re-encode with metadata removal) / `documents` (quarantine plus a pluggable scanner; refused in production without one).
- **Delivery records:** per-row idempotency UUIDs reused across retries; Brevo `idempotencyKey` and `duplicate_parameter` handling; provider message ids; attempt history (`outbox_attempts`).
- **Operations CLI** (`npm run ops`): status, failed, show, replay (`--resend` for delivered emails), export (formula-safe CSV), pending-age, reconcile. Hourly webhook alerts for stale or failed deliveries; `/api/health` returns 503 when unhealthy.
- **Turnstile:** Cloudflare test keys refused in production (Worker, preflight and build); siteverify hostname check in production.
- **Preview live email:** opt-in real sending on previews, restricted to `TEST_RECIPIENTS`.
- **Preview analytics isolation:** previews load only a separate test GTM container (`preview.gtmContainerId`).
- **Performance:** zod removed from client bundles, upload UI code-split, icon library replaced with inline SVG. About 142–147 KB gzipped JS per page.
- **Accessibility:** header, buttons, grids and credential pills reflow at 320 px and at 200 % browser text size; privacy controls on campaign pages.
- **Lifecycle:** `npm run framework -- init | status | upgrade`, `framework.manifest.json`, `.all8/framework.json`; `npm run release:check`.
- **Preflight:** rejects example domains and addresses and placeholder Turnstile keys for production.
- **Template hygiene:** sample customer pack removed from the template; tests use the demo pack and a freshly scaffolded pack.

### Required changes for site packs created before 0.1.0
- `site.json`: replace `analytics.consentMode` with the `privacy` block (docs/privacy.md); add `uploads.mode` if any form shows uploads.
- `deploy.json`: optional `preview.gtmContainerId` and `preview.liveEmail`.
- D1: apply `worker/migrations/0003_delivery_history.sql`.
