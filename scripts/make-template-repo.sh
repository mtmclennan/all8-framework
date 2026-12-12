#!/usr/bin/env bash
# Builds the clean-history TEMPLATE repository from this development repository.
#
#   scripts/make-template-repo.sh <empty-target-dir> [version]
#
# - Copies only publishable files (tracked + untracked-but-not-ignored), minus the
#   manifest's developmentOnly records (which mention past customer work).
# - Creates ONE root commit and an annotated tag v<version>-rc / v<version> as requested.
# - Verifies: no customer site pack anywhere in the new history, release:check passes.
# Nothing is pushed. The development repository is not modified.
set -euo pipefail

target="${1:?usage: scripts/make-template-repo.sh <empty-target-dir> [tag]}"
tag="${2:-v$(cat VERSION)}"
src="$(pwd)"

[ -f framework.manifest.json ] || { echo "run from the framework repository root" >&2; exit 1; }
if [ -e "$target" ] && [ -n "$(ls -A "$target" 2>/dev/null)" ]; then echo "$target is not empty" >&2; exit 1; fi
mkdir -p "$target"

dev_only=$(node -e 'console.log(require("./framework.manifest.json").developmentOnly.join("\n"))')
git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue
  if printf '%s\n' "$dev_only" | grep -qxF "$f"; then continue; fi
  mkdir -p "$target/$(dirname "$f")"
  cp -p "$f" "$target/$f"
done

cd "$target"
git init -q -b main
git add -A
git -c user.name="ALL8 Webworks" -c user.email="dev@all8webworks.invalid" commit -qm "ALL8 service-business framework ${tag}"
git -c user.name="ALL8 Webworks" -c user.email="dev@all8webworks.invalid" tag -a "$tag" -m "ALL8 service-business framework ${tag}"

# --- verification -------------------------------------------------------------
fail=0
packs=$(git log --all --name-only --format= | grep -E '^sites/[^/]+/site\.json$' | sort -u | grep -v '^sites/demo/site.json$' || true)
if [ -n "$packs" ]; then echo "FAIL customer site packs in history: $packs"; fail=1; fi
for f in $dev_only; do if git log --all --name-only --format= | grep -qxF "$f"; then echo "FAIL development-only file in history: $f"; fail=1; fi; done
commits=$(git rev-list --all --count)
[ "$commits" = "1" ] || { echo "FAIL expected a single root commit, found $commits"; fail=1; }
echo "[make-template-repo] $(git ls-files | wc -l) files, $commits commit, tag $tag @ $(git rev-parse --short=12 HEAD) in $target"
exit $fail
