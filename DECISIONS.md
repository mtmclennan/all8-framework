# Decisions

Status: **Accepted** (built), **Proposed** (needs the ALL8 framework owner's approval), **Pending client** (needs the customer).

## D-001 Static export + one Worker, no Next.js server adapter — Accepted
Cloudflare now recommends vinext (beta) for new Next.js apps on Workers and keeps OpenNext for existing apps (developers.cloudflare.com, checked 2026-12-12). Both run Next's server on workerd, which is still moving. Every public page here is content that can be prerendered, so we use `output: "export"` on Workers Static Assets plus a small hand-written Worker for `/api/*`.
- **Gains:** no adapter dependency; pages served from CDN with zero compute; cheapest option; the Worker is plain TypeScript and fully tested.
- **Costs:** no ISR, no server actions, no on-request image optimization; content changes need a rebuild (seconds).
- **Reversal:** templates are ordinary server components; moving to vinext/OpenNext later means removing `output: "export"` and moving the API into route handlers.

## D-002 One repository per customer; framework is a template — Accepted
Matches spec §2 (no multi-tenant SaaS). The framework repo carries `sites/demo` only; `scripts/new-site.mjs` scaffolds a customer pack. Customer sample packs are kept outside the template (D-033); tests use the demo pack and a freshly scaffolded pack.

## D-003 Repository JSON as the default content store — Accepted
JSON + zod is typed, diffable, reviewable in PRs and easy for AI tools to edit correctly. Long-form text is Markdown inside fields. Covers management models A and C.

## D-004 CMS via a provider, deferred — Proposed
Sanity (ALL8's existing CMS) will implement `ContentProvider` when a customer chooses Model B/D. Not built yet: no customer has asked for it, and building it speculatively would add cost without a verified need.

## D-005 Verification as data — Accepted
Every fact and entry records `confirmed | public-source | unverified` and its source. The production build refuses anything not confirmed. This turns "only publish verified information" from a guideline into a gate.

## D-006 Plain `<img>` with explicit dimensions; images optimized before commit — Accepted
Static export cannot use the Next image server. Images are committed as WebP/AVIF at sensible sizes with width/height (no CLS). A build-time variant generator (srcset) is planned once real photo volumes justify it (I-012).

## D-007 Native HTML over HeroUI for the public site — Accepted (approved 2026-12-12)
HeroUI components are client components and add JavaScript to every page that uses them. Public pages use semantic HTML + Tailwind (`<details>` menus/FAQs, native form controls). HeroUI remains available for genuinely interactive features (calculators, portals). This deviates from ALL8's default stack — please confirm.

## D-008 Lead capture: persist first, deliver from an outbox — Accepted
Pattern carried over from ALL8-website (`captureLeadNotification` before enrichment), made durable: D1 insert before acknowledgment, outbox retries with backoff, alerting on final failure, idempotency on a client UUID.

## D-009 Consent mode per site — Superseded by D-027
`analytics.consentMode`: `"opt-in"` (nothing until accepted) or `"notice"` (on by default with opt-out). Google Consent Mode v2 signals are sent either way. Framework default for new sites is `"opt-in"`.

## D-010 Attribution storage — Proposed
With analytics consent: localStorage for `attributionStorageDays` (default 30). Without: sessionStorage for the current visit only, used solely to attribute an inquiry the visitor sends. `0` disables storage. Confirm this is acceptable per customer.

## D-011 Email provider — Proposed
Internal notifications use Brevo (ALL8's current transactional provider), behind the adapter interface. Customer acknowledgment emails are not sent yet (I-011): they need copy approval and a verified sending domain.

## D-012 AI crawler policy — Accepted (configurable)
Search crawlers (incl. AI search: OAI-SearchBot, PerplexityBot, Claude-SearchBot) are separated from training crawlers (GPTBot, ClaudeBot, Google-Extended…). Default: allow search, block training. llms.txt is off by default and documented as experimental.

## D-013 FAQPage markup off by default — Accepted
Google restricts FAQ rich results to authoritative government and health sites. Markup is opt-in per site.

## D-014 (withdrawn) Customer-specific colour decision
Moved to that customer's own repository. Rule kept: a brand colour that fails WCAG AA for text is replaced by the nearest passing shade for interactive elements only, with the business's sign-off.

## D-015 Zod 4 — Accepted
New project, so current major. ALL8-website uses zod 3; schemas are not shared across repos, so no conflict.

## D-016 Outbox leases and claim tokens — Accepted
Single-statement `UPDATE … RETURNING` claims rows atomically in D1; a 2-minute lease plus a claim token means only the current holder can complete, retry or fail a row. Verified against Miniflare's D1 with concurrent claims. Delivery is at-least-once; providers without idempotency keys (Brevo) can, rarely, send a duplicate after a lost response.

## D-017 Fail loud, never simulate in production — Accepted
The log adapter throws if constructed in production. Missing credentials leave rows pending (`not_configured`) and alert on every lead and hourly from cron, instead of dropping or pretending to deliver. Missing Turnstile still fails closed (spam protection is not optional).

## D-018 Stronger idempotency — Accepted
Same submission UUID + same content → duplicate (no new delivery); same UUID + different content → 409 and the original is kept. Content fingerprint excludes volatile fields (tokens, timestamps).

## D-019 Deployment config generated from the site pack — Accepted
No customer is hardcoded in the framework (a test enforces it). `deploy.json` holds non-secret settings; secrets are listed by `requiredSecrets()` and verified with `preflight --remote`.

## D-020 Build-time media pipeline (sharp) — Accepted
WebP variants (480–2000 px) + srcset, PNG social images per page, favicons/app icons. Runs at build so the static export needs no image server. Cached by content hash.

## D-021 Customer acknowledgment email — Accepted (opt-in per site)
Approved wording only (`forms.acknowledgment`, must be confirmed for production); visitor-supplied content limited to an escaped, length-capped name; sent only after Turnstile/rate limiting; at most N per recipient per 24 h (salted hash), retry-safe per lead; Reply-To is the business.

## D-022 Uploads — Superseded by D-028
Private R2, content-sniffed allowlist (JPEG/PNG/WebP/HEIC/PDF; never SVG/HTML), size and count limits, ids bound to the submission, signed expiring links, sandboxed download headers, cron cleanup. No virus scanning (I-024).

## D-023 Consent records v2 — Superseded by D-027
Versioned, expiring (~13 months), GPC-aware, with a persistent "Privacy choices" control; withdrawal clears persistent attribution and tracking cookies.

## D-024 Layout as configuration — Accepted
Hero/card/header variants and section ordering give each customer a distinct site without forking templates. New layouts are added to the framework, not to a customer repo.

## D-025 Node engines — Accepted
`^22.19.0 || ^24.0.0`: wrangler 4 needs ≥ 22.19, vitest 4 supports 22.12+/24, and scripts use native TypeScript stripping (22.18+). `.nvmrc` = 24.

## D-026 Brevo delivery is at-least-once — Accepted
Brevo's transactional API accepts an `idempotencyKey` (UUID) and rejects repeats within 30 minutes (`duplicate_parameter`). Each outbox row stores its own UUID, reused for every retry, and the adapter sends it (in both the documented header and body positions, until a live test shows which Brevo honours). A duplicate response counts as delivered. Retries after 30 minutes can duplicate an email whose first response was lost. We accept that rather than risk losing a lead, and never claim exactly-once. Operator replays issue a new key on purpose. `ops reconcile` checks Brevo's event log for bounces and blocks.

## D-027 Privacy categories, opt-in and Consent Mode basic by default — Accepted
Four categories (essential, analytics, advertising, campaign attribution) replace the single consent mode. New packs: `opt-in`, Google Consent Mode `basic` (no Google request before consent), 365-day expiry (30–395 configurable), GPC respected. Presets record the intended region and enforce minimums (`eu-uk`, `ca-qc` require opt-in + basic). They are not a compliance claim (docs/privacy.md). Identifiers are stripped server-side without attribution consent.

## D-028 Upload modes: disabled / images / documents — Accepted
Disabled by default. Images: signature check, pixel and dimension limits before decoding, re-encoded to WebP by the Cloudflare Images binding (all metadata removed), random keys, private R2, expiring signed links. Production refuses image uploads without the binding rather than storing originals. Documents (PDF): quarantine plus a provider-independent scanner contract. No bundled antivirus; production refuses documents without a scanner. Sending files to a third-party scanner needs the customer's approval (docs/uploads.md). HEIC dropped: it cannot be decoded safely in the Worker.

## D-029 Previews never touch production analytics or real recipients — Accepted
Previews load a GTM container only if `deploy.json → preview.gtmContainerId` names a separate test container (preflight rejects the production id). Real email on previews is opt-in (`preview.liveEmail`) and restricted to the `TEST_RECIPIENTS` secret; anything else is withheld and recorded.

## D-030 Turnstile test keys are for tests only — Accepted
Cloudflare's published test keys are allowed in development and preview (automated tests). Production refuses them at three points: the Worker treats a test secret as missing (fails closed, alerts), preflight rejects a test site key, and the production build throws. In production, siteverify's `hostname` must be one of the site's hosts.

## D-031 Client bundle: zod-free browser code, inline icons — Accepted
The browser uses `lib/forms/core.ts`, a zod-free mirror of the server rules. Compile-time `Same<>` assertions keep it identical to the zod schemas the Worker enforces. The upload picker is code-split. lucide-react was replaced with server-rendered inline SVGs generated from Lucide's path data (ISC). Result: about 142–147 KB gzipped per page, against a floor of about 115 KB for React + the Next.js router.

## D-032 Operations through a CLI, alerts through a webhook — Accepted
No admin dashboard. `npm run ops` covers status, failures, per-lead history, replay, export (formula-safe CSV), pending age and Brevo reconciliation, using the operator's own wrangler login. Alerts go to `ALERT_WEBHOOK_URL`, independent of the email provider that may be failing. `/api/health` returns 503 for stale or failed deliveries, for an external uptime monitor.

## D-033 Template lifecycle: manifest, init, upgrade from tagged releases — Accepted
`framework.manifest.json` lists framework-owned paths. `framework init` scaffolds the customer pack and records the version and file hashes. `framework upgrade --ref vX.Y.Z` replaces framework files from a tagged release, never touches the customer pack, and blocks when a locally modified framework file would be overwritten (`--force` keeps copies). Customer packs never live in the template. `release:check` enforces it along with secret, licence and audit checks.

## D-034 One outbox row per claim, ownership re-checked before sending — Accepted
Claiming 25 rows under one 120 s lease let rows queued behind slow providers be sent after their lease had expired, so another runner could send them too. Now each row is claimed just before its delivery. The lease is verified and renewed right before the provider call, the call is capped at 25 s (well inside the lease), and each run has a time budget. Delivery stays at-least-once: a runner killed after the provider accepted, or a provider that answers after the cap, can lead to a retry. The retry reuses the row's idempotency key, which Brevo deduplicates for 30 minutes. Regression tests: `tests/worker/leases.test.ts`.

## D-035 Upgrades trust only annotated semver tags and never re-baseline local edits — Accepted
Upgrades accept only an annotated `vX.Y.Z` tag whose commit and `VERSION` match. They record the tag and commit SHA, require a clean tree, journal before writing (`framework abort` restores), and compute "what the release changed" against the recorded baseline. The new baseline is the release's hashes, so a local edit to an untouched framework file stays visible and keeps blocking. Customer-owned paths are excluded by code, not by the manifest. Tests: `tests/framework-lifecycle.test.ts`.

## D-036 Untrusted validation separate from privileged deployment — Accepted
`ci.yml` handles pull requests with no secrets. Preview deploys come only from `main` or a manual dispatch by a write-access user, serialized in one concurrency group, with credentials only on the wrangler steps. Production is manual, from `main` only. Actions are pinned to SHAs. Approval enforcement depends on the GitHub plan; required environment reviewers need Enterprise for private repos (docs/github-setup.md). Per-PR isolated previews (Workers preview URLs) are a possible later improvement, not needed for one-site repositories.

## D-037 Scanner requests and verdicts are both authenticated — Accepted
The HMAC covers the file's SHA-256 digest, a timestamp, a single-use request id, the object key and the content type. The scanner must check the time window, digest, signature and replay. Verdicts must be signed over the request id, digest and verdict. Anything unverifiable leaves the file in quarantine.

## D-038 Ownership recorded at init; ALL8 never a mandatory reviewer of customer-managed repos — Accepted
`framework init --ownership all8|customer|hybrid` writes CODEOWNERS and `.all8/ownership.json` from explicit GitHub handles. No personal account is hard-coded.

## D-039 Clean-history template — Accepted
The template is built by `scripts/make-template-repo.sh` as a single root commit containing only publishable, non-development files. The script verifies that no customer pack exists anywhere in its history. The development repository, whose history contains the sample customer pack, is kept separately and is never published as the template.

