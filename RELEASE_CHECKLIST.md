# Release checklist (template repository)

For publishing a framework version as the private GitHub template. Publishing a release, making the repository public or changing its visibility needs the ALL8 framework owner's approval.

## Clean
- [ ] Working tree clean except the intended changes (`git status`)
- [ ] No local state: `.dev.vars`, `.env*`, `.wrangler/`, `out/`, `.next/`, `wrangler*.generated.json`, local databases, lead exports (all gitignored; `release:check` re-verifies)
- [ ] `sites/` contains only `demo` (fictitious, `demo: true`). Customer packs live in customer repositories.
- [ ] No customer-private assets, test submissions or real personal data in fixtures, docs or examples
- [ ] Git **history** holds no customer packs. The development repository's early history contains a customer sample pack, so the template is published from the **separate clean-history repository** built by `scripts/make-template-repo.sh` (single root commit; the script verifies that no path in history matches a customer pack)

## Checks (record actual output in VERIFICATION.md)
- [ ] `npm ci` in a fresh clone succeeds on Node 24 and 22.19+
- [ ] `npm run typecheck` · `npm run lint` · `npm test`: 0 errors, all pass
- [ ] `SITE_ID=demo DEPLOYMENT_ENV=preview npm run build`: `[postbuild] … 0 error(s)`
- [ ] `npm run release:check -- --audit`: 0 problems. This covers:
  - forbidden files and extra site packs;
  - secret patterns;
  - ignore rules for secrets and personal data;
  - Actions pinned to commit SHAs, workflow permissions, no secrets in pull-request workflows;
  - licences of production dependencies and `npm audit --omit=dev`;
  - VERSION, package.json and CHANGELOG agreement.
- [ ] Accepted vulnerabilities in SECURITY.md re-reviewed (date updated)
- [ ] `node scripts/js-weight.mjs out` after the demo preview build: largest page ≤ 150 KB gz
- [ ] Live validation (docs/live-validation.md) results recorded in VERIFICATION.md; anything not validated is listed in KNOWN_LIMITATIONS.md
- [ ] Manual screen-reader review (docs/accessibility-test-script.md) recorded
- [ ] GitHub secret scanning and push protection enabled on the template repository (Settings → Code security)
- [ ] Fresh-customer test: copy the release to an empty folder → `npm run framework -- init …` → `npm ci` → tests → preview build
- [ ] Upgrade test from the previous release (UPGRADE_GUIDE.md "Tested")

## Version
- [ ] `VERSION` and `package.json` bumped (semver; see UPGRADE_GUIDE.md)
- [ ] `CHANGELOG.md`: user-facing changes, **required site-pack/deploy changes**, new migrations, known limitations
- [ ] KNOWN_LIMITATIONS.md current

## Publish (with approval)
- [ ] In the clean template repository: commit, create the **annotated** tag `vX.Y.Z` (upgrades refuse lightweight tags), and push the branch and tag to the **private** template repository
- [ ] Repository is marked as a template; visibility stays private
- [ ] Announce to whoever maintains customer sites, with the upgrade notes
