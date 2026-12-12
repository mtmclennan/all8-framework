# Known limitations (v0.1.0-rc.2)

Written so nobody has to discover these in production.

## Not yet validated against live services
These integrations are implemented and covered by automated tests with mocked providers or local emulators. They have **not** been exercised against the real service, so they are not described as production-ready:
- **Cloudflare deployment** (Worker + Static Assets + D1 + R2 + Images + cron + rate limiting) on a real account. Everything has run locally under `wrangler dev`/Miniflare only.
- **Turnstile** widget and siteverify against Cloudflare. The test-key and hostname logic is unit-tested.
- **Brevo** sending, the `idempotencyKey` deduplication window, and `ops reconcile` against the real events API. The header-vs-body placement of `idempotencyKey` is ambiguous in Brevo's documentation, so the adapter sends both; the live test must confirm which one Brevo honours.
- **GTM/GA4** on real test properties: Tag Assistant, DebugView, consent-state checks. Network-level consent enforcement is verified with a placeholder container id.
- **GitHub Actions** preview and production deploy workflows (syntax-checked and policy-checked by `release:check`, never run). What GitHub can *enforce* (code-owner review, environment reviewers) depends on the plan; on private repositories, required environment reviewers need GitHub Enterprise (docs/github-setup.md).
- **Scanner contract** against a real scanning service: the reference verifier and client are tested together, not against a deployed scanner.
- **Lighthouse on a deployed preview.** Current numbers are local (static server, simulated mobile throttling), without third-party tags.

## By design
- **At-least-once delivery.** Each row is claimed just before delivery, its lease is re-checked, and provider calls are capped at 25 s. Still, a runner killed after the provider accepted, or a provider answering after the cap, leads to a retry. Retries reuse the idempotency key, so Brevo deduplicates them within 30 minutes.
- **At-least-once email.** Brevo deduplicates repeated `idempotencyKey`s for 30 minutes only. A retry after a lost response outside that window can send a duplicate notification. There is no exactly-once delivery (docs/operations.md).
- **Bot protection depends on Turnstile.** If siteverify is unreachable, production rejects the submission (503) rather than accepting unverified input. The visitor sees an error and can retry or call.
- **No admin dashboard.** Operations use the `ops` CLI and the alert webhook.
- **No bundled antivirus.** Document uploads require an external scanner the business approves (docs/uploads.md).
- **Static site.** Content changes need a rebuild and deploy (minutes). There is no CMS yet; the ContentProvider interface allows adding one.

## Performance
- Client JavaScript is about **142–147 KB gzipped** per page (React 19 + Next.js router ≈ 115 KB of that). The 150 KB budget is met; the 100 KB stretch target is not reachable without replacing the Next.js runtime.
- Local mobile Lighthouse medians: 96–99, LCP 1.6–2.3 s, CLS 0 (VERIFICATION.md). Real devices, real networks and GTM/GA4 will lower these; measure on the deployed preview with and without tags before launch.

## Accessibility
- Automated axe-core (WCAG 2.2 AA + best practice) reports 0 violations on the key templates. Scripted keyboard, focus, reflow (320 px), 200 % text, reduced-motion and dialog checks pass.
- **Not done yet:** the manual screen-reader pass (script ready: docs/accessibility-test-script.md) (NVDA/JAWS/VoiceOver/TalkBack) and testing with disabled users. Automated and scripted checks do not establish WCAG conformance. Do not claim conformance on a customer's accessibility page until a manual review is done.

## Privacy
- Presets are starting points, not legal compliance (docs/privacy.md). The business approves the privacy policy, the consent model and any third-party processors.

## Dependencies
- `npm audit` (all dependencies) reports 2 moderate findings in a **build-time** dev dependency: `@tailwindcss/typography` → `postcss-selector-parser` (GHSA-rj75-hqrm-r3gf, CPU exhaustion on hostile selectors). It only parses the framework's own CSS at build time and never sees visitor input. npm's suggested "fix" is a downgrade, so it is accepted until upstream releases a patch. Production dependencies: 0 findings.

## Framework lifecycle
- Upgrades replace framework files wholesale. Local edits to framework files are kept, stay flagged, and block any release that changes them (by design; UPGRADE_GUIDE.md). Upgrades need a clean git working tree.
- Previews are one shared environment per site, serialized (no per-PR preview URLs).
- `npm run release:check` is a template-repository tool. In a customer repository it reports the customer's own pack as a problem, which is expected there.
