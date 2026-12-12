# Production-readiness checklist (per site)

Automated (must pass): `npm run typecheck` · `npm run lint` · `npm test` · `SITE_ID=<id> DEPLOYMENT_ENV=production npm run build` (validate + postbuild 0 errors) · `SITE_ID=<id> npm run preflight -- production --remote` (0 errors).

## Content and claims
- [ ] Every fact in site.json `confirmed` with source recorded
- [ ] All published content `confirmed`; no placeholder assets; images rights-cleared
- [ ] Privacy and accessibility pages approved (no DRAFT)
- [ ] Testimonials have written permission

## SEO
- [ ] Old-to-new URL map complete; every 301 one hop to a relevant page; removed pages 404/410
- [ ] Production robots.txt allows crawling, lists sitemap; preview disallows all
- [ ] Canonical host (www vs apex) redirect configured in Cloudflare
- [ ] Rich Results Test / Schema validator on home, a service, an article
- [ ] Search Console + Bing verification; submit sitemap after launch

## Conversion and tracking
- [ ] Test submission from each form type reaches the business (production Worker)
- [ ] Failure path: delivery outage → retry → alert received
- [ ] Turnstile: real (not test) keys; production rejects without them; `/api/health` shows no `turnstile_test_key`
- [ ] Privacy: no googletagmanager/google-analytics request before consent (DevTools network, first visit); Reject all keeps it that way; Accept all loads the container; withdrawal via Privacy choices; GPC; notice not shown to returning visitors
- [ ] Without attribution consent the stored lead has no click IDs/anonymous id (`npm run ops -- show <id>`)
- [ ] GTM/GA4 events verified in Tag Assistant / DebugView; conversions = generate_lead only
- [ ] No PII in analytics payloads or URLs
- [ ] tel:/mailto: links correct; storefront links correct

## Accessibility and performance
- [ ] axe 0 violations on key templates; keyboard-only pass (skip link, menu, privacy dialog, form errors); 320 px reflow and 200 % text without horizontal scroll; reduced motion
- [ ] Screen-reader pass (NVDA or VoiceOver + one mobile reader): forms, errors, privacy notice and dialog. Automated checks are not conformance.
- [ ] Mobile test on a real device over throttled network; LCP image eager, others lazy
- [ ] Lighthouse mobile on the deployed preview, median of ≥ 3 runs per key template, with and without tags (target ≥ 95, LCP ≤ 2.5 s, CLS ≤ 0.1); client JS ≤ 150 KB gz
- [ ] Lighthouse (lab) recorded as diagnostic; field CWV monitored after launch

## Worker
- [ ] `/api/health` with HEALTH_TOKEN returns no problems
- [ ] Each configured destination delivers a test lead; acknowledgment (if enabled) uses approved wording
- [ ] Temporarily remove a delivery secret on preview-like setup → lead stored, row pending, alert received; restore → delivered
- [ ] Uploads (if enabled): allowed file attaches, disguised file rejected, EXIF/GPS gone from the stored image, signed link opens and expires; documents stay quarantined until the scanner clears them
- [ ] `npm run ops -- status` / `failed` / `pending-age` work against production with your login; an outage drill (bad Brevo key on preview → pending + alert → fix → delivered) done once

## Operations
- [ ] Email DNS records preserved through cutover; rollback plan written (previous Worker version via `wrangler rollback`, DNS TTLs lowered beforehand)
- [ ] Secrets set with `wrangler secret put`; none in repo
- [ ] Preview environment cannot send real notifications (log adapter) — verified
- [ ] D1 retention period agreed and set (RETENTION_DAYS)
- [ ] Uptime monitor on `/api/health` (with token) and an alert webhook someone reads
- [ ] Ownership arrangement recorded (docs/handover.md); analytics/ads/Search Console owned by the business
