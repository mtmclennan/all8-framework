# Release verification record

What was actually run for each release, with results. Anything not listed here has not been verified. KNOWN_LIMITATIONS.md lists what is still open.

## v0.1.0-rc.2 (2026-12-12)

**Environment:** Linux build container, Node 22, Chromium (Playwright), Lighthouse 12. Local `wrangler dev` (Miniflare/workerd) with local D1. No live Cloudflare, Brevo or Google services yet: see "Pending".

### Automated
- `npm run typecheck` (app + Worker): 0 errors. `npm run lint`: 0 problems.
- `npm test`: **18 files, 153 tests passed**. These include:
  - real Miniflare D1: lease renewal, idempotency keys, attempt history, replay/resend counts, erase, retention purge;
  - lease regressions: slow provider, run budget, concurrent processors, expired lease, worker interruption, provider timeout, bounded duplicate;
  - framework lifecycle against real git: 14 cases;
  - scanner signing/verification;
  - Turnstile; preview live email;
  - uploads with real images.
- Demo preview build: validate 0 errors; postbuild 22 pages, 0 errors. `preflight -- preview`: 0 errors.
- `release:check -- --audit`: 0 problems. It covers:
  - 215 files;
  - secret patterns and ignore rules;
  - actions pinned to SHAs, workflow permissions, no secrets in PR workflows;
  - licences of 143 production dependencies;
  - `npm audit --omit=dev` clean.
  Accepted dev-only advisory: see SECURITY.md.
- JavaScript: largest page **147.2 KB gz** (`scripts/js-weight.mjs`; budget ≈ 150 KB).

### Browser checks against the local Worker (52/52 passed)
- **Consent at the network level:**
  - no Google requests on first visit, after Reject all, or across navigation;
  - Accept all loads only the preview test container;
  - analytics-only stores no identifiers;
  - withdrawal deletes attribution;
  - GPC denies ads and attribution;
  - expired consent asks again;
  - no notice without JavaScript;
  - returning visitors: notice hidden before hydration, no console errors.
- A form submitted with everything rejected succeeds; the stored attribution has no click IDs.
- Uploads (documents mode): photo and PDF accepted; disguised file rejected.
- **Keyboard and layout:**
  - skip link first, visible focus, 25 visible tab stops;
  - mobile menu, privacy dialog (focus in, Escape out), error summary focus and field linkage;
  - 48 px sticky CTAs;
  - reflow at 320 px and 200 % text without horizontal scroll;
  - reduced motion.
- **SEO on served responses:**
  - preview `X-Robots-Tag` and meta noindex; canonical and og:image;
  - JSON-LD graph; direct answer + FAQ in HTML;
  - preview robots.txt; landing page noindex and not in the sitemap;
  - 404/410/301 correct; images with alt, dimensions and srcset.
- axe-core WCAG 2.2 AA + best practice on 5 templates: 0 violations. **This is not a conformance claim.**
- **Cron:** a scheduled run on the local Worker completed (`outbox_run`, no lease losses). Ops status: all deliveries delivered.

### Lifecycle
- **Clean-history template** (`scripts/make-template-repo.sh`): 213 files, **1 commit**, annotated tag `v0.1.0-rc.2`. The script verified that no customer pack or development record exists anywhere in its history. A name scan for known customer names found none.
- **Fresh clone of the template** (Node 22.23):
  - `npm ci` (566 packages);
  - typecheck OK, lint OK, **153 tests passed**;
  - `release:check -- --audit` 0 problems;
  - demo preview build: validate 0 errors, postbuild 22 pages 0 errors;
  - largest page JS 147.2 KB gz.
- **Independent customer repository** (template archive, new history), `framework init northside-plumbing … --ownership hybrid --owners @all8-dev --content-owners @northside-co/office`:
  - CODEOWNERS and ownership.json generated as specified;
  - `npm ci`, **156 tests passed**;
  - preview build 0 errors (8 pages);
  - `framework status` clean.
- **Upgrade** of that repository to a simulated `v0.1.0-rc.3` (changed file, new migration, removed doc):
  - a branch ref was refused;
  - the dry run listed 6 changes;
  - the upgrade recorded tag + commit SHA and previous version;
  - customer pack byte-identical;
  - `npm ci`, 156 tests passed, preview build 0 errors;
  - migration 0004 applied to local D1; `status` clean; no temporary clone left.

### Performance (local static server, simulated mobile, no third-party tags, median of 5)
Measured on the rc.1 build. rc.2 changes no page code (same bundle sizes).
| Page | Score | LCP | CLS | TBT |
|---|---|---|---|---|
| Home | 98 | 1.73 s | 0 | 117 ms |
| Service | 96 | 1.93 s | 0 | 194 ms |
| Landing page | 99 | 2.19 s | 0 | 107 ms |
| Quote | 99 | 1.57 s | 0 | 73 ms |
| Contact | 98 | 2.25 s | 0 | 82 ms |

### Pending (needs authorised ALL8 test accounts; docs/live-validation.md)
- Cloudflare preview deployment, Turnstile, D1, cron, rate limiting, secrets, R2/Images, rollback, noindex.
- Brevo: delivery, receipt, idempotency placement, duplicate handling, failure → alert → replay, reconcile.
- GA4/GTM on test properties: network and reporting, consent, GPC, no PII.
- Lighthouse on the deployed preview, with and without tags.
- Manual screen-reader review (docs/accessibility-test-script.md).
