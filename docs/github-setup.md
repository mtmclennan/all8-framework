# GitHub setup and what each plan actually enforces

The workflows are designed so that **untrusted code never sees deployment credentials**, whatever the plan:

| Workflow | Runs on | Credentials | Purpose |
|---|---|---|---|
| `ci.yml` | every pull request (incl. forks), push to `main` | none; read-only token | typecheck, lint, tests, production audit, framework integrity, preview builds, Worker dry-run bundle |
| `deploy-preview.yml` | push to `main`; manual "Run workflow" | Cloudflare token **only in the migrate/deploy steps** | the shared preview environment |
| `deploy-production.yml` | manual only, `main` only, site id typed to confirm | Cloudflare token only in preflight/migrate/deploy steps | production |

- **One shared preview, serialized.** Preview deployments queue in the `preview-environment` concurrency group: one at a time, never cancelled mid-deploy. Pull requests do not deploy previews automatically, so two open PRs cannot overwrite each other. To preview a branch, someone with write access runs *Deploy preview* on that branch. The job summary and the Worker version message record which branch and commit is live.
- **Actions are pinned to commit SHAs** (`actions/checkout` v4.4.0, `actions/setup-node` v4.4.0). Update them deliberately: resolve the new tag to its commit and update both the SHA and the comment. `npm run release:check` fails on any unpinned action, a missing `permissions:` block, `pull_request_target`, or a pull-request workflow that references secrets.
- **The Cloudflare API token** should be a custom token with only *Workers Scripts: Edit*, *D1: Edit* (plus *Workers R2 Storage: Edit* if uploads are used), limited to the one account. Use separate tokens for preview and production where the plan allows environment secrets.
- **Residual risk.** `npm ci` runs dependency install scripts before the deploy steps in the same job. A compromised dependency could therefore tamper with later steps. The lockfile, `npm audit` in CI and pinned actions reduce this risk but do not remove it.

## What enforcement is available (private repositories)

Checked against GitHub's documentation (December 2026). Confirm on the account before relying on it.

| Control | Free (private) | Pro / Team (private) | Enterprise Cloud (private) |
|---|---|---|---|
| Branch protection / rulesets on `main` | ✗ | ✓ | ✓ |
| Require pull-request reviews | ✗ | ✓ | ✓ |
| **Require review from code owners** (CODEOWNERS enforced) | ✗ (CODEOWNERS only *requests* reviews) | ✓ via branch protection | ✓ |
| Environments + environment secrets | ✗ | ✓ | ✓ |
| Environment **required reviewers** / wait timers | ✗ | ✗ (public repos only) | ✓ |
| Deployment branch restrictions on environments | ✗ | ✓ | ✓ |

What this means in practice:
- **CODEOWNERS alone enforces nothing.** It enforces approval only when a branch rule requires code-owner review, and that needs Pro/Team or Enterprise for private repositories.
- **On Free private repositories** the only production gate is *who has write access*, because only they can run `Deploy production`. Secrets are repository secrets, available to any workflow that references them. Keep the collaborator list minimal, and remember that a write-access user could edit a workflow to read them.
- **On Pro/Team:**
  - protect `main` (require PR + code-owner review, block force-push);
  - create `preview` and `production` environments with their own secrets;
  - restrict `production` to the `main` branch.
  Required reviewers on the environment are not available, so the manual dispatch with confirmation is the approval step.
- **On Enterprise Cloud:** also add required reviewers (and *Prevent self-review*) to `production`.

Record the plan and settings for each customer repository in `.all8/ownership.json` and the handover inventory (docs/handover.md).

## Customer repository checklist

1. Created from the template (no shared history) and initialised with `npm run framework -- init … --ownership <arrangement>`. That writes `.github/CODEOWNERS` for the arrangement:
   - ALL8-managed: ALL8 reviews framework, deploy and business-fact files;
   - hybrid: ALL8 reviews framework and deploy; the business reviews content;
   - customer-managed: the business only, with no ALL8 reviewer.
2. Repository variable `SITE_ID`; secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. Use environment secrets where the plan allows.
3. Settings → Code security: enable **secret scanning** and **push protection** where available for the plan.
4. Settings → Actions → General: "Read repository contents" as the default token permission; require approval for workflows from fork contributors.
5. Apply the branch, environment and reviewer rules the plan supports (table above).
