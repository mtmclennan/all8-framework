# Upgrade guide

## Versioning

The framework uses semantic versioning (`VERSION`, `package.json`, git tags `vX.Y.Z` on the template repository):

- **Patch** (0.1.1): fixes only. No content or config changes needed.
- **Minor** (0.2.0): new capabilities, backwards compatible. New optional config has defaults, and new D1 migrations are additive.
- **Major** (1.0.0): a site pack or deploy.json change is required. CHANGELOG.md lists each step.

While the version is 0.x, minor releases may also need small config changes; CHANGELOG.md says so explicitly when they do.

## Who owns which files

`framework.manifest.json` is the contract:
- **Framework paths** (`src/`, `worker/`, `scripts/`, `tests/`, `docs/workflows/`, configs, `sites/demo/`, …) are replaced on upgrade.
- **Customer paths** (`sites/<siteId>/`, `.all8/`, `.github/CODEOWNERS`, `README.md`) are never touched.

Customise a site through its pack: content, `site.json` options, `theme.css`, form definitions, layout settings. If a site truly needs a code change, make it upstream in the framework (with a config switch), release it, and upgrade. A local edit to a framework file blocks the next upgrade until it is resolved. That is deliberate, so local forks never drift silently.

## How to upgrade a customer repository

```bash
git switch -c framework-vX.Y.Z                                # working tree must be clean and committed
npm run framework -- status                                   # ideally: no local framework changes
npm run framework -- upgrade <template-git-url> --ref vX.Y.Z --dry-run
npm run framework -- upgrade <template-git-url> --ref vX.Y.Z  # add --verify-signature if releases are signed
npm ci && npm run typecheck && npm test && npm run validate:content
DEPLOYMENT_ENV=preview npm run build
git add -A && git commit -m "Upgrade ALL8 framework to vX.Y.Z"
```

Then:
1. Read CHANGELOG.md from your old version to the new one, and apply any listed site-pack changes.
2. If the upgrade printed **new D1 migrations**, apply them to the preview database first (`npx wrangler d1 migrations apply DB --remote -c wrangler.generated.json` after `npm run deploy:config -- preview`), deploy the preview, check `/api/health` and send a test lead. Then repeat for production.
3. Open a pull request. CI must pass. Merge, then deploy production through the protected workflow.

What `upgrade` checks and does:
- **Only a verified release tag.** The ref must be `vMAJOR.MINOR.PATCH` and exist as an **annotated tag** in the source. Branches, commit ids, lightweight tags and branches named like tags are refused. The checked-out commit must equal the tag's commit, and the release's `VERSION` must match the tag. `--verify-signature` additionally runs `git verify-tag` with your keys. The tag, the exact commit SHA and the source are recorded in `.all8/framework.json`, with the previous release under `previous`.
- **Clean working tree required**, so an interrupted upgrade can always be undone. Re-running the same tag is a no-op. Downgrades are refused unless `--allow-downgrade`.
- **Release changes are measured against the recorded baseline, not your files.** A file you edited that the release does **not** change is left alone and listed. Because the new baseline is the *release's* hash, your edit stays visible to `framework status` and blocks the next release that touches that file. Local changes never silently become "the framework".
- **Blocked (unless `--force`)**:
  - a file you changed that the release also changes or deletes;
  - a new framework file whose path you already use for something else.
  `--force` keeps your copies under `.all8/conflicts/v<old-version>/` and then applies the release.
- **Customer-owned paths are never written**, whatever a release's manifest says: `sites/<your site>/` (and every pack except `sites/demo/`), `.all8/`, `.github/CODEOWNERS`, `README.md`.
- Temporary clones are deleted after success, refusal, error and dry runs.

### If an upgrade is interrupted
The upgrade writes `.all8/upgrade-in-progress.json` before changing anything. If it is interrupted (crash, Ctrl+C, closed laptop), `framework status` reports it and further upgrades are refused. Run:
```bash
npm run framework -- abort      # git reset --hard + clean back to the last commit, then removes the marker
```
and start again. Because the tree was clean when the upgrade began, nothing of yours is lost.

## Rolling back

Before deploying: `git switch main` and delete the branch. After deploying: `npx wrangler rollback <version-id> -c wrangler.generated.json` restores the previous Worker and assets, and reverting the merge commit restores the code. D1 migrations are additive, so the previous Worker keeps working with the newer schema. Never ship a migration that drops or renames a column in the same release as code that stops using it.

## Tested

`tests/framework-lifecycle.test.ts` runs every case above against real git repositories on each test run:
- local edits the release does and does not touch;
- collisions;
- deletions;
- customer-owned files under a hostile manifest;
- invalid refs (branch, unknown, lightweight, mislabelled, branch named like a tag);
- downgrades;
- dirty trees;
- an interrupted upgrade and `abort`;
- repeated upgrades;
- temporary-folder cleanup.

Earlier, the full cycle was also run by hand against an independently initialised sample repository: template v0.1.0 → `init` → `npm ci`, tests and preview build → v0.1.1 (changed file, new migration, removed doc) → upgrade blocked by a local edit → dry run → upgrade → tests, preview build and local `d1 migrations apply` → v0.1.2 with `--force` (local copy preserved). See VERIFICATION.md.
