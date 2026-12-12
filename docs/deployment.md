# Deployment (Cloudflare Workers + Static Assets)

Nothing deploys without a person. Customer repos deploy through `.github/workflows/deploy-preview.yml` and the protected `deploy-production.yml`; the commands below are the same steps run by hand.

## One-time setup per site (needs approval; free tier covers expected usage)
```bash
npx wrangler login
npx wrangler d1 create <worker>-leads            # → deploy.json production.d1DatabaseId
npx wrangler d1 create <worker>-preview-leads    # → deploy.json preview.d1DatabaseId
npx wrangler r2 bucket create <bucket>           # only if a form enables uploads
# Turnstile widget for the production and preview hostnames → deploy.json turnstileSiteKey
npm run deploy:config -- production
npx wrangler d1 migrations apply DB --remote -c wrangler.generated.json   # preview first, then production
npm run preflight -- production --remote        # lists every missing secret
npx wrangler secret put <NAME> -c wrangler.generated.json   # once per listed secret
```
Required secrets are listed by `preflight` (production: HASH_SALT, TURNSTILE_SECRET, ALERT_WEBHOOK_URL, HEALTH_TOKEN, plus BREVO_API_KEY for email destinations, LEAD_WEBHOOK_URL/SECRET for webhooks, SCANNER_URL/SECRET for document uploads; preview with `liveEmail`: BREVO_API_KEY and TEST_RECIPIENTS). Use a different value for every site and environment.

## Preview
```bash
SITE_ID=<id> DEPLOYMENT_ENV=preview npm run build
SITE_ID=<id> npm run deploy:preview      # deploy:config → preflight → wrangler deploy
```
Preview: noindex (meta + header + robots), drafts visible, every destination simulated unless `preview.liveEmail` is on (real email to `TEST_RECIPIENTS` only). Tags load only from `preview.gtmContainerId`, a separate test container. Protect the preview hostname with Cloudflare Access if it must not be reachable by the public. Turnstile test keys are fine here; production refuses them.

## Production
```bash
SITE_ID=<id> DEPLOYMENT_ENV=production npm run build   # fails on unconfirmed content
SITE_ID=<id> npm run deploy:production                 # preflight --remote must pass
```
Then attach the custom domain, set the www/apex canonical redirect rule, check `/api/health` (with `x-health-token`), add an uptime monitor on it, confirm an alert reaches `ALERT_WEBHOOK_URL`, and run QA_CHECKLIST.md. Day-to-day monitoring and recovery: docs/operations.md.

## Rollback
`npx wrangler deployments list -c wrangler.generated.json` → `npx wrangler rollback <version-id> -c wrangler.generated.json`. D1 migrations are additive; never drop columns in a migration that ships with a deploy you might roll back.
