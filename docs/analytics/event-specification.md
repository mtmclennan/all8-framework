# Analytics event specification

Source of truth: `src/lib/analytics/events.ts`. Components call `track()`; GTM owns vendor tags.

| Event | Kind | Fired when | Params |
|---|---|---|---|
| page_view | diagnostic | every route change | page_path, page_title |
| view_service | diagnostic | service page view | item_id |
| view_landing_page | diagnostic | LP view | item_id, campaign_id |
| click_cta | diagnostic | click on any CTA link | cta_id, cta_location |
| click_phone | diagnostic | click on tel: link — **intent, not a call** | cta_id, cta_location |
| click_email | diagnostic | click on mailto: link | cta_id, cta_location |
| click_store | diagnostic | storefront link | cta_id |
| form_start | diagnostic | first focus in a form | form_name |
| form_error | diagnostic | client validation failure | form_name, error_fields |
| generate_lead | **conversion** | server returned `captured:true` — once per submission UUID | form_name, service_name, campaign_id |
| request_quote | **conversion** | as above, quote forms only | service_name |
| schedule_appointment | conversion | booking integration (not built) | — |
| qualified_lead, quote_sent, deal_won | downstream | from CRM via offline conversion import (not built) | — |

Rules: never fire conversions on failure or honeypot; no PII (the scrubber drops name/email/phone/message-like keys and any email/phone-like values); events only after analytics consent; GTM loads only on production builds. Import only `generate_lead` (or `request_quote`) as ad-platform conversions; tracked calls come from a call-tracking provider, never `click_phone`.
