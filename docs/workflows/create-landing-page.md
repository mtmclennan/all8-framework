# Workflow: create a campaign landing page

Use a landing page when a campaign needs a message the normal service page doesn't carry (specific audience, offer or ad group). If the service page already matches the ad's intent, send traffic there instead.

1. File: `sites/<id>/content/landing-pages/<slug>.json` (schema `LandingPageSchema`). Route: `/lp/<slug>`.
2. `campaignId`: the same id used in the ad platform / UTM `utm_campaign`, so leads and analytics line up.
3. `headline` must echo the ad and keyword; `problem` and `valueProposition` in the customer's words.
4. `benefits` 1–6; `faqs` ≤ 6 short ones; `proof` references existing published testimonials/projects only.
5. `form.formType` and `form.submitLabel` describe the one action (e.g. "Request a site assessment").
6. Indexing: `seo.noindex` defaults to `true` for landing pages — keep it for short-lived or duplicative pages (they stay crawlable and are excluded from the sitemap). Only set `false` for a unique, lasting page that deserves organic traffic.
7. Enable the module (`site.json → features.landingPages: true`), validate, preview, and test a submission: the lead record should carry `attribution.campaignId`.
8. Ads URL: `https://<domain>/lp/<slug>?utm_source=google&utm_medium=cpc&utm_campaign=<campaignId>` (Google auto-tagging adds `gclid`).
