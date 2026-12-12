# Ownership and handover

Every customer site is a separate repository created from the private ALL8 template, with its own Cloudflare Worker, D1 database, Turnstile widget, secrets and (if used) R2 bucket. Nothing is shared between customers. That separation is what makes any of the three arrangements below possible, and what makes moving between them a checklist instead of a rebuild.

Agree the arrangement in writing before launch. `npm run framework -- init … --ownership all8|customer|hybrid` records it in `.all8/ownership.json` and generates a matching `.github/CODEOWNERS`. In a customer-managed repository ALL8 is never a required reviewer. Which of these rules GitHub actually enforces depends on the plan (docs/github-setup.md). When the arrangement changes (A → B → C), edit both files in the same pull request.

## The three arrangements

| | A. ALL8-managed | B. Customer-owned, ALL8-maintained | C. Full handover |
|---|---|---|---|
| Domain registrar and DNS | Customer (always) | Customer | Customer |
| Cloudflare account (Worker, D1, R2, Turnstile) | ALL8's account, one project per customer | Customer's account; ALL8 invited as a member with least privilege | Customer's account; ALL8 removed |
| GitHub repository | ALL8 organisation (private) | Customer's organisation; ALL8 has write access | Customer's organisation; ALL8 removed |
| Email sending (Brevo or other) | ALL8 sub-account or customer account; sending domain authenticated on the customer's domain | Customer's account | Customer's account |
| GA4 / GTM / Search Console / ad accounts | **Customer-owned properties**, ALL8 granted access | Customer-owned, ALL8 access | Customer-owned, ALL8 access removed |
| Leads (D1 data) | Stored in ALL8's account on the customer's behalf; ALL8 is a service provider | Customer's account | Customer's account |
| Secrets | ALL8 sets and rotates | ALL8 sets; customer can rotate | Customer rotates **all** of them at handover |
| Framework upgrades | ALL8 | ALL8 | Customer's developer (UPGRADE_GUIDE.md) |
| Typical fit | Small businesses that want it looked after | Businesses with their own IT/accounts | Businesses with their own developer or agency |

Rules that hold in every arrangement:
- **The customer owns the domain, analytics properties, ad accounts and Search Console.** ALL8 is added as a user. Never create those under ALL8's ownership: they are the hardest things to transfer later.
- **The customer owns their content and their leads.** On request, ALL8 exports leads (`npm run ops -- export`) and deletes them under the agreed retention.
- **Never reuse credentials across customers.** Each customer has its own HASH_SALT, HEALTH_TOKEN, Turnstile secret, alert webhook and API keys.
- Shared ALL8 credentials (for example an ALL8 Brevo key used for testing) are never used for a customer's production site.

## Handover checklist (moving to B or C)

**Before**
- [ ] Customer has created (or confirmed) their Cloudflare account and GitHub organisation, and ALL8 has been invited.
- [ ] Inventory written: Worker name, D1 database ids, R2 bucket, Turnstile widget, secrets **by name only**, DNS records, alert destination, health-check monitor, analytics properties, framework version (`.all8/framework.json`).
- [ ] Lead export taken and delivered securely if the customer wants a copy (`ops -- export`; personal data).

**Move**
- [ ] Transfer the GitHub repository to the customer's organisation (history is kept), or have the customer create one and push.
- [ ] In the customer's Cloudflare account: `wrangler d1 create`, update `deploy.json` ids, `wrangler d1 migrations apply`, and import data if leads are to move (`wrangler d1 export` → `wrangler d1 execute --file`).
- [ ] New Turnstile widget in the customer's account; new site key in `deploy.json`.
- [ ] Set **new** secrets in the customer's account (`npm run preflight -- production --remote` lists them). Do not copy old values.
- [ ] Deploy to the customer's preview, then production. Repoint the custom domain. Check `/api/health` and send a test lead.
- [ ] Update GitHub Actions secrets (Cloudflare API token, account id) to the customer's.

**After**
- [ ] Rotate anything ALL8 knew: Brevo key, webhook secrets, HEALTH_TOKEN, alert webhook, Cloudflare API tokens.
- [ ] Remove ALL8 from Cloudflare, GitHub, Brevo, GA4/GTM, Search Console and ad accounts, as agreed (arrangement C).
- [ ] Delete the old Worker, D1 database and R2 bucket from ALL8's account **after** the customer confirms the new setup and the data copy. Record the date.
- [ ] Give the customer: this repository, CUSTOMER_SETUP.md, docs/operations.md, UPGRADE_GUIDE.md, KNOWN_LIMITATIONS.md and the inventory (without secret values).

## Ending an engagement under arrangement A

Same as the handover checklist. If the customer does not want the site moved, take a final lead export for them, then delete the Worker, database and bucket after the agreed notice period. Point them to their domain registrar so their domain and email are not affected.
