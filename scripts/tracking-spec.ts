// Generates sites/<id>/TRACKING.md: the GTM/ad-platform setup specification for this site.
//   SITE_ID=<id> node scripts/tracking-spec.ts
import fs from "node:fs";
import path from "node:path";

import { EVENTS } from "../src/lib/analytics/events.ts";
import { loadSitePack, resolveSiteId } from "../src/lib/content/repository.ts";

const id = resolveSiteId();
const { site } = loadSitePack(path.join("sites", id));
const a = site.analytics;
const ads = a.ads;
const rows = Object.entries(EVENTS).map(([name, e]) => `| \`${name}\` | ${e.kind} | ${e.purpose} |`).join("\n");
const md = `# Tracking specification — ${site.publicName}

Generated from \`sites/${id}/site.json\` and \`src/lib/analytics/events.ts\`. Do not edit by hand; run \`npm run tracking:spec\`.

## Containers and IDs

| Setting | Value |
|---|---|
| GTM container | ${a.gtmContainerId ?? "**not set** — no tags load"} |
| GA4 measurement ID | ${a.ga4MeasurementId ?? "not set"} |
| Consent | model \`${site.privacy.model}\`, Google Consent Mode \`${site.privacy.googleConsentMode}\` (basic = GTM is not requested until analytics or advertising consent), preference expiry ${site.privacy.consentMaxAgeDays} days, GPC ${site.privacy.respectGpc ? "respected" : "ignored"} |
| Google Ads | ${ads.googleAds ? `${ads.googleAds.conversionId}; lead label \`${ads.googleAds.leadLabel ?? "—"}\`; quote label \`${ads.googleAds.quoteLabel ?? "—"}\`` : "not configured"} |
| Microsoft UET | ${ads.microsoftUetTagId ?? "not configured"} |
| LinkedIn Insight | ${ads.linkedinPartnerId ?? "not configured"} |
| Meta Pixel | ${ads.metaPixelId ?? "not configured"} |
| Attribution | ${a.attributionStorageDays} days in localStorage with *attribution* consent; without it nothing is stored and click IDs are dropped (browser and Worker) |

Production loads the container above, after consent. Previews load **only** a separate test container named in \`deploy.json → preview.gtmContainerId\` (never the production one; preflight checks); without it, previews push events to \`dataLayer\` but load no tags. Development never loads tags.

## Events (dataLayer \`event\` names)

| Event | Kind | Meaning |
|---|---|---|
${rows}

Common parameters: \`page_path\`, \`cta_id\`, \`cta_location\`, \`form_name\`, \`service_name\`, \`campaign_id\`, \`landing_page\`, \`variant\`. Personal data is stripped before any push.

## GTM setup

1. **Consent:** enable Consent Overview; every tag requires \`analytics_storage\` (GA4) or \`ad_storage\` + \`ad_user_data\` (ads tags).
2. **Triggers:** Custom Event triggers named exactly as the events above.
3. **GA4:** Google tag with ${a.ga4MeasurementId ?? "the GA4 ID"}; GA4 event tags forwarding each event with its parameters. Mark **only** \`generate_lead\` as a key event (and \`request_quote\` if quotes are reported separately).
${ads.googleAds ? `4. **Google Ads:** conversion tag ${ads.googleAds.conversionId}/${ads.googleAds.leadLabel ?? "<label>"} on \`generate_lead\`${ads.googleAds.quoteLabel ? `; ${ads.googleAds.conversionId}/${ads.googleAds.quoteLabel} on \`request_quote\`` : ""}. Conversion Linker tag on all pages. Use the submission id (\`transaction_id\`) for de-duplication if added.` : "4. Google Ads: not configured."}
${ads.microsoftUetTagId ? `5. **Microsoft Ads:** UET tag ${ads.microsoftUetTagId}; custom conversion goal on event \`generate_lead\`.` : "5. Microsoft Ads: not configured."}
${ads.linkedinPartnerId ? `6. **LinkedIn:** Insight Tag ${ads.linkedinPartnerId}; conversion on \`generate_lead\`.` : "6. LinkedIn: not configured."}
${ads.metaPixelId ? `7. **Meta:** Pixel ${ads.metaPixelId}; \`Lead\` standard event on \`generate_lead\`.` : "7. Meta: not configured."}

## Rules

- \`click_phone\` is intent, never a conversion. Real calls come from a call-tracking provider.
- Never import diagnostic events as ad conversions.
- Verify in GTM Preview + GA4 DebugView on the production domain before launch; record results in QA_CHECKLIST.md.
`;
fs.writeFileSync(path.join("sites", id, "TRACKING.md"), md);
console.log(`[tracking-spec] wrote sites/${id}/TRACKING.md`);
