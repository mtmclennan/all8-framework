# Security

## Reporting a problem
Email the ALL8 Webworks maintainer listed in the repository settings. Do not open a public issue. Include the site, steps to reproduce, and whether personal data may be involved. Customer-site incidents that may involve personal data are also reported to the customer promptly, so they can meet their own notification duties.

## Secrets
- Secrets live only in Cloudflare Worker secrets (`wrangler secret put`) and GitHub Actions secrets. They are never committed, never placed in `deploy.json`, `site.json`, docs or tests, and never shared between customers.
- `npm run preflight -- <target> --remote` lists the secrets each deployment needs.
- `npm run release:check` scans for key patterns before a release. Enable GitHub secret scanning and push protection on every repository.
- Rotate on staff or agency change, on handover (docs/handover.md) and after any suspected exposure.

## Built-in protections (summary)
- Lead intake: origin allow-list, rate limiting, Turnstile (server-verified, hostname-checked; test keys refused in production), schema validation on both client and server, server-side enforcement of each form's field rules, honeypot, payload size limits.
- Durability: leads stored before acknowledgment; outbox with leases and claim tokens; alerting via a webhook independent of the email provider.
- Data: only a hashed IP is stored, and campaign identifiers are kept only with consent (stripped on the server too). There is a retention purge. Exports neutralise spreadsheet formulas.
- Uploads: off by default; signature-based type checks; pixel limits before decode; re-encoding with metadata removed; private storage; random keys; expiring signed links; a quarantine plus scanner for documents.
- Headers: CSP, `X-Content-Type-Options`, `Referrer-Policy`, frame protection; previews are `noindex` by header, meta and robots.txt.
- Production gate: builds refuse unconfirmed facts, placeholders, TODOs and DRAFT legal pages. Preflight refuses placeholder ids, test keys and example domains.

## Dependencies and accepted vulnerabilities
- **Release gate:** `npm run release:check -- --audit` (runs `npm audit --omit=dev`) must report 0 production findings. CI runs `npm audit --omit=dev --audit-level=moderate` on every pull request; production deploys use `--audit-level=high`.
- **Accepted (dev/build-time only), reviewed 2026-12-12:**

| Advisory | Package path | Why accepted | Remediate when |
|---|---|---|---|
| GHSA-rj75-hqrm-r3gf (moderate, CPU exhaustion on crafted selectors) | `@tailwindcss/typography` → `postcss-selector-parser` | Runs only at build time, on the framework's own CSS. No visitor or customer input reaches it. npm's suggested fix is a downgrade. | an upstream patch is released (then upgrade in the next framework release); **or** a site pack starts feeding third-party/user CSS into the build; **or** the package becomes a runtime dependency; **or** the severity is raised to high/critical |

Any new finding is either fixed before release or added here with the same four columns and a review date. Re-review at every release.
- **GitHub Actions** are pinned to full commit SHAs, workflows declare minimal `permissions`, and pull-request workflows never reference secrets (`release:check` enforces all three). See docs/github-setup.md for what each GitHub plan can enforce, and the residual risk of install scripts in deploy jobs.
- Keep Next.js and wrangler current. Upgrades go through the framework release process (UPGRADE_GUIDE.md).

## Files that must never be committed
`.gitignore` excludes `.dev.vars*`, `.env*` (except `.env.example`), `.wrangler/` (local D1 databases), `*.sqlite*`, `*.db`, lead exports (`*.csv`, `*.xlsx`, `exports/`), keys (`*.pem`, `*.key`, `*.p12`) and generated config. `release:check` verifies these rules and scans every publishable file for key patterns. `npm run ops -- export` refuses to write personal data anywhere git could track it.

## Third-party services and verification
- **Scanner requests** are signed over the file's SHA-256 digest, a timestamp and a single-use request id. The scanner must reject stale, altered or replayed requests, and the Worker accepts only verdicts signed for that exact request and file. Everything else leaves the file in quarantine (docs/uploads.md).
- **Turnstile** test keys are refused in production by the Worker, preflight and the build. In production a token must have been issued for this site's hostname.
