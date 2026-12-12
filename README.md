# ALL8 Service Business Framework

A reusable, static-first website template for service businesses. Configuration and verified content go in. Out comes a fast, accessible, search-ready site with consent-aware tracking and lead capture that does not lose inquiries.

This is the **template repository**. Each customer gets their own private repository created from it (CUSTOMER_SETUP.md). The only site pack here is `sites/demo`, a fictitious business used for development and tests; it can never be deployed to production.

- **Stack:** Next.js 16 (App Router, static export) · React 19 · TypeScript strict · Tailwind 4 · Zod 4 · Cloudflare Workers + Static Assets + D1 (+ optional R2 / Images)
- **Node:** 22.19+ or 24 (`.nvmrc`)
- **Version:** see `VERSION` and CHANGELOG.md

## Start here

| If you want to… | Read |
|---|---|
| Start a new customer site | CUSTOMER_SETUP.md |
| Write or change content (people and AI agents) | CLAUDE.md, docs/workflows/ |
| Understand how it works | ARCHITECTURE.md, DECISIONS.md |
| Deploy, monitor, recover leads | docs/deployment.md, docs/operations.md |
| Configure privacy/consent or uploads | docs/privacy.md, docs/uploads.md |
| Hand a site over / agree who owns what | docs/handover.md |
| Upgrade a customer site | UPGRADE_GUIDE.md |
| Release a new framework version | RELEASE_CHECKLIST.md |
| Know what is not proven yet | KNOWN_LIMITATIONS.md, VERIFICATION.md |
| Validate against live services | docs/live-validation.md, docs/accessibility-test-script.md |
| Configure GitHub safely for the plan you have | docs/github-setup.md |
| Report a vulnerability | SECURITY.md |

## Develop the framework

```bash
npm ci
SITE_ID=demo npm run dev                              # http://localhost:3000
npm run typecheck && npm run lint && npm test
SITE_ID=demo DEPLOYMENT_ENV=preview npm run build     # static build + postbuild SEO/link checks
SITE_ID=demo npm run worker:dev                       # Worker + assets + local D1 on :8787
```

Windows PowerShell: `$env:SITE_ID="demo"; npm run dev`.

## Commands

| Command | What it does |
|---|---|
| `npm run validate:content` | Schema, references, media, verification, claims, legal and TODO checks |
| `DEPLOYMENT_ENV=preview npm run build` | Static build to `out/` + postbuild verification |
| `npm run preflight -- preview\|production [--remote]` | Deployment readiness gate (ids, keys, secrets, example domains) |
| `npm run deploy:config -- <target>` | Generate `wrangler.generated.json` from the site pack |
| `npm run ops -- <command>` | Lead delivery status, replay, export, reconcile (docs/operations.md) |
| `npm run tracking:spec` | Generate `sites/<id>/TRACKING.md` for the GTM/ads build |
| `npm run framework -- init\|status\|upgrade\|abort` | Customer repository lifecycle (CUSTOMER_SETUP.md, UPGRADE_GUIDE.md) |
| `npm run live:check -- <preview-url>` | Read-only checks against a deployed preview (docs/live-validation.md) |
| `npm run brevo:probe` | Live test of Brevo's idempotency handling (authorised inbox only) |
| `node scripts/js-weight.mjs out` | Compressed JS per page against the 150 KB budget |
| `node scripts/lh-summary.mjs <dir>` | Median Lighthouse results from a folder of JSON reports |
| `npm run new-site -- <id> "<Name>" <origin>` | Scaffold a site pack (used by `framework init`) |
| `npm run release:check [-- --audit]` | Template release gate (RELEASE_CHECKLIST.md) |

`SITE_ID` is required here because the template has no customer pack recorded. Customer repositories record theirs at `init`.
