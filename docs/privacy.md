# Privacy, consent and tracking

> **Not legal advice and no compliance guarantee.** The framework gives each business conservative, configurable controls. Whether a configuration meets PIPEDA, Ontario or Quebec (Law 25), GDPR/UK GDPR, US state laws or ad-platform policies is for the business and its advisers to decide. The privacy policy text (`sites/<id>/content/legal/privacy.md`) must be written for and approved by the business; production builds refuse a page still marked DRAFT.

## Categories

| Category | What it covers | Default |
|---|---|---|
| Essential | Serving pages, sending forms, spam protection (Turnstile), remembering the privacy choice | Always on |
| Analytics | GA4 via GTM (`analytics_storage`) | Off until allowed |
| Advertising | Ad platforms' measurement (`ad_storage`, `ad_user_data`, `ad_personalization`) | Off until allowed |
| Campaign attribution | Storing UTM parameters, click IDs (gclid, gbraid, wbraid, msclkid, fbclid…) and an anonymous id, and forwarding them with an inquiry | Off until allowed |

The notice only lists the categories a site actually uses. A site with no GTM, no ad IDs and `attributionStorageDays: 0` shows no notice at all.

## Configuration (`site.json → privacy`)

```json
"privacy": {
  "model": "opt-in",              // "opt-in" (default) or "notice" (analytics on by default, with a notice)
  "googleConsentMode": "basic",   // "basic" (default): no Google tag requested before consent; "advanced": tags load with denied defaults
  "consentMaxAgeDays": 365,       // 30–395; after this the visitor is asked again
  "respectGpc": true,             // Global Privacy Control denies advertising and attribution
  "jurisdictionPreset": "ca-on"   // ca-on | ca-qc | us-general | eu-uk | custom
}
```

New site packs are created with `opt-in` + `basic` + 365 days + GPC respected.

**Presets** label the intended region and enforce a minimum: `eu-uk` and `ca-qc` require `opt-in` + `basic`, and `eu-uk` caps consent age at 395 days (13 months). `ca-on` and `us-general` do not loosen anything. They record the choice so a reviewer can see it. Changing a preset never changes the legal position of the site by itself.

## What the code guarantees (tested)

Verified in the browser at the network level (VERIFICATION.md):

- First visit: no request to googletagmanager.com or google-analytics.com, and nothing stored for attribution.
- "Reject all": still no tag requests; navigation keeps it that way; forms submit normally.
- "Accept all": the configured container loads. On previews this is only the separate test container from `deploy.json → preview.gtmContainerId`, never production's.
- Per category: analytics-only loads GTM but stores no click IDs.
- Withdrawal (Privacy choices → Reject all): stored attribution is deleted, first-party `_ga*`, `_gcl*` and similar cookies are cleared, consent is recorded as denied.
- GPC: "Accept all" still leaves advertising and attribution denied.
- Expiry: a decision older than `consentMaxAgeDays` is discarded and the visitor is asked again.
- No JavaScript: no optional tags can run, so no notice is shown.
- The notice is in the static HTML, so it does not delay rendering. Returning visitors never see it flash: a tiny head script hides it before first paint.

Without attribution consent, identifiers are stripped **twice**: in the browser before the form is sent, and again on the server (`withoutIdentifiers`) before anything is stored or forwarded. A tampered request cannot store a click ID the visitor did not allow.

## Google Consent Mode

- **Basic (default):** the GTM container is not requested at all until analytics or advertising is granted. The `default` consent command (all denied) is still pushed first, so tags configured with consent checks behave correctly when they do load.
- **Advanced:** GTM loads immediately with everything denied, and Google may send cookieless pings. Choose it only with the business's informed agreement. `eu-uk` and `ca-qc` forbid it.

## Before launch

- [ ] Privacy policy written/approved by the business (names the categories above, Turnstile, Brevo/email processing, retention period, contact).
- [ ] `jurisdictionPreset` and `model` chosen by the business, recorded in DECISIONS for that site.
- [ ] GTM container: every tag has the right consent requirement (GA4 → analytics_storage; ads tags → ad_storage + ad_user_data). Check with Tag Assistant: no hits before consent.
- [ ] `sites/<id>/TRACKING.md` regenerated (`npm run tracking:spec`) and handed to whoever builds the container.
