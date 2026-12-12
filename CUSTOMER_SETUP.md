# Customer setup

From an empty folder to a deployed preview for a new customer. Every step that creates an account, a cloud resource or a cost needs approval first (CLAUDE.md rule 9).

## 1. Create the repository (no shared history)

On GitHub: **ALL8 template repository → Use this template → private repository** named for the customer. Then:

```bash
git clone <customer-repo-url> && cd <repo>
nvm use                          # Node 24 (.nvmrc); 22.19+ also works
npm ci
npm run framework -- init <siteId> "<Public Name>" https://www.customer-domain.ca --ownership all8|customer|hybrid --owners @<github-user-or-org/team> [--content-owners @<customer-org/team>]
git add -A && git commit -m "Initialise <siteId> on ALL8 framework v$(cat VERSION)"
```

`init` scaffolds `sites/<siteId>/` (every fact `unverified`, every page `draft`, placeholder assets, TODO markers). It also:
- removes template-only files and writes a customer README;
- writes `.github/CODEOWNERS` and `.all8/ownership.json` for the agreed arrangement (docs/handover.md):
  - `all8`: ALL8 reviews framework, deploy and business-fact files;
  - `hybrid`: ALL8 reviews framework and deploy, the business reviews content;
  - `customer`: the business only, with no ALL8 reviewer;
- records the framework version and file hashes in `.all8/framework.json`.

Commit all of it. CODEOWNERS only enforces reviews where the GitHub plan supports required code-owner review (docs/github-setup.md). `sites/demo` stays: it is the fictitious pack the test suite uses, and it can never be deployed to production.

With the site recorded, `SITE_ID` is optional in this repository.

## 2. Fill the site pack from the business

Follow `CLAUDE.md` and `docs/workflows/`. Use only information the business supplies. Record `verification` for every fact, and `confirmed` only with written confirmation (who and when). Then:

```bash
npm run validate:content                                  # 0 errors
DEPLOYMENT_ENV=preview npm run build                      # [postbuild] … 0 error(s)
npm run dev                                               # http://localhost:3000
```

Decide with the business:
- Privacy model and preset (`docs/privacy.md`). The privacy policy text is theirs to approve.
- Uploads: leave `disabled` unless needed (`docs/uploads.md`).
- Acknowledgment email wording, if enabled.
- The ownership arrangement (`docs/handover.md`).

## 3. Cloudflare preview (isolated)

Use the account the ownership arrangement names. All of this fits the free tier except R2, which needs a payment method on file. Use names that say what they are: `<siteId>-preview-leads` and so on.

```bash
npx wrangler login
npx wrangler d1 create <worker>-preview-leads          # → deploy.json preview.d1DatabaseId
# Turnstile widget for the preview hostname (dashboard) → deploy.json preview.turnstileSiteKey
# R2 bucket only if uploads are enabled:  npx wrangler r2 bucket create <worker>-preview-uploads
npm run deploy:config -- preview
npx wrangler d1 migrations apply DB --remote -c wrangler.generated.json
npm run preflight -- preview --remote                    # lists missing secrets
npx wrangler secret put HASH_SALT -c wrangler.generated.json     # and each other listed secret
npm run deploy:preview
```

Previews are `noindex` (meta tag, `X-Robots-Tag` header and `robots.txt`) and simulate every delivery. To protect them from the public as well, put the `*.workers.dev` preview behind **Cloudflare Access** (free for small teams) or keep its URL private.

Optional checks on the preview:
- **Real email:** set `deploy.json → preview.liveEmail: true` and the `TEST_RECIPIENTS` secret (comma-separated authorised addresses). Real sends go only to those addresses (`docs/operations.md`).
- **Tags:** set `preview.gtmContainerId` to a separate test container. The production container is never loaded on previews.
- **Turnstile:** Cloudflare's test keys (`1x00000000000000000000AA` site key, `1x0000000000000000000000000000000AA` secret) are fine for preview and automated tests. Production refuses them.

## 4. Production

Run `QA_CHECKLIST.md` end to end. Production needs:
- Every fact and published page `confirmed`. No placeholders, TODOs or DRAFT legal pages; the build refuses otherwise.
- Its own D1 database, Turnstile widget, secrets and alert webhook.
- `npm run preflight -- production --remote` with 0 errors.

Then `npm run deploy:production`, attach the custom domain, set up the www/apex redirect, add an uptime monitor on `/api/health`, and send a real test lead. DNS changes are made by whoever owns DNS, never as a side effect of deployment.

## 5. Keep it current

`npm run framework -- status` shows whether framework files were changed locally. Upgrades follow `UPGRADE_GUIDE.md`.
