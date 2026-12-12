# Tracking specification — Harbourline Mechanical (Demo)

Generated from `sites/demo/site.json` and `src/lib/analytics/events.ts`. Do not edit by hand; run `npm run tracking:spec`.

## Containers and IDs

| Setting | Value |
|---|---|
| GTM container | GTM-DEMO000 |
| GA4 measurement ID | not set |
| Consent | model `opt-in`, Google Consent Mode `basic` (basic = GTM is not requested until analytics or advertising consent), preference expiry 365 days, GPC respected |
| Google Ads | not configured |
| Microsoft UET | not configured |
| LinkedIn Insight | not configured |
| Meta Pixel | not configured |
| Attribution | 30 days in localStorage with *attribution* consent; without it nothing is stored and click IDs are dropped (browser and Worker) |

Production loads the container above, after consent. Previews load **only** a separate test container named in `deploy.json → preview.gtmContainerId` (never the production one; preflight checks); without it, previews push events to `dataLayer` but load no tags. Development never loads tags.

## Events (dataLayer `event` names)

| Event | Kind | Meaning |
|---|---|---|
| `page_view` | diagnostic | Page traffic |
| `view_service` | diagnostic | Service interest |
| `view_landing_page` | diagnostic | Campaign destination |
| `click_cta` | diagnostic | CTA engagement |
| `click_phone` | diagnostic | Telephone contact intent — NOT a completed call |
| `click_email` | diagnostic | Email contact intent |
| `form_start` | diagnostic | Form engagement |
| `form_error` | diagnostic | Form usability issues |
| `generate_lead` | conversion | Inquiry durably captured by the server |
| `request_quote` | conversion | Captured lead whose form type is a quote request |
| `schedule_appointment` | conversion | Confirmed booking (booking integration only) |
| `file_download` | diagnostic | Resource engagement |
| `click_store` | diagnostic | External storefront referral |
| `qualified_lead` | downstream | Qualified CRM opportunity |
| `quote_sent` | downstream | Quotation issued |
| `deal_won` | downstream | Successful commercial outcome |

Common parameters: `page_path`, `cta_id`, `cta_location`, `form_name`, `service_name`, `campaign_id`, `landing_page`, `variant`. Personal data is stripped before any push.

## GTM setup

1. **Consent:** enable Consent Overview; every tag requires `analytics_storage` (GA4) or `ad_storage` + `ad_user_data` (ads tags).
2. **Triggers:** Custom Event triggers named exactly as the events above.
3. **GA4:** Google tag with the GA4 ID; GA4 event tags forwarding each event with its parameters. Mark **only** `generate_lead` as a key event (and `request_quote` if quotes are reported separately).
4. Google Ads: not configured.
5. Microsoft Ads: not configured.
6. LinkedIn: not configured.
7. Meta: not configured.

## Rules

- `click_phone` is intent, never a conversion. Real calls come from a call-tracking provider.
- Never import diagnostic events as ad conversions.
- Verify in GTM Preview + GA4 DebugView on the production domain before launch; record results in QA_CHECKLIST.md.
