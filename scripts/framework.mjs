// ALL8 framework lifecycle for customer repositories.
//
//   node scripts/framework.mjs init <siteId> "<Public Name>" https://www.example.com \
//        --ownership all8|customer|hybrid [--owners @org/team,@user] [--content-owners @user]
//   node scripts/framework.mjs status
//   node scripts/framework.mjs upgrade <git-url-or-path> --ref vX.Y.Z [--dry-run] [--force]
//   node scripts/framework.mjs abort        # undo an interrupted upgrade (see UPGRADE_GUIDE.md)
//
// Guarantees (tests/framework-lifecycle.test.ts):
// - Upgrades come only from an annotated semver release TAG (never a branch or a
//   commit); the tag name, its VERSION file and the exact commit SHA are recorded.
// - The working tree must be clean, so `abort` (or plain git) can always restore it.
// - The baseline recorded after an upgrade is the RELEASE's file hashes, never
//   the local files: a local edit to a framework file stays visible to `status`
//   and keeps blocking upgrades until it is resolved, even if the release did
//   not touch that file.
// - Customer-owned paths (the site pack, .all8/, CODEOWNERS, README) are never
//   written, whatever the incoming manifest says.
// - Temporary clones are removed on success, failure and dry runs.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const RECORD = ".all8/framework.json";
const JOURNAL = ".all8/upgrade-in-progress.json";
const TAG_RE = /^v(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => rest.includes(`--${n}`);
const valueFlags = new Set(["--ref", "--ownership", "--owners", "--content-owners"]);
const opt = (n) => {
  const i = rest.indexOf(`--${n}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const positional = rest.filter((a, i) => !a.startsWith("--") && !(i > 0 && valueFlags.has(rest[i - 1])));

class Refusal extends Error {}
const refuse = (m) => {
  throw new Refusal(m);
};
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const git = (args, cwd = ".") => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Paths a framework file may never be written to, whatever a release's manifest claims. */
function customerOwned(f, siteId) {
  return f === "README.md" || f === ".github/CODEOWNERS" || f.startsWith(".all8/") || (f.startsWith("sites/") && !f.startsWith("sites/demo/")) || (siteId && f.startsWith(`sites/${siteId}/`));
}

/** Files under the manifest's framework paths, relative to root (tracked + untracked, not ignored). */
function frameworkFiles(root, siteId) {
  const manifest = readJson(path.join(root, "framework.manifest.json"));
  const listed = git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"], root).split("\0").filter(Boolean);
  const owned = (f) => manifest.framework.some((p) => f === p || f.startsWith(p + "/"));
  return { manifest, files: listed.filter((f) => owned(f) && !customerOwned(f, siteId)).sort() };
}

function record(data) {
  fs.mkdirSync(".all8", { recursive: true });
  fs.writeFileSync(RECORD, JSON.stringify(data, null, 2) + "\n");
}

function localChanges(rec) {
  const modified = [];
  const missing = [];
  for (const [f, h] of Object.entries(rec.files)) {
    if (!fs.existsSync(f)) missing.push(f);
    else if (sha(f) !== h) modified.push(f);
  }
  return { modified, missing };
}

function cmpVersion(a, b) {
  const pa = a.match(TAG_RE.source.replace(/^\^v/, "^")) ?? [];
  const pb = b.match(TAG_RE.source.replace(/^\^v/, "^")) ?? [];
  for (let i = 1; i <= 3; i++) if (Number(pa[i]) !== Number(pb[i])) return Number(pa[i]) - Number(pb[i]);
  if (pa[4] && !pb[4]) return -1; // 0.2.0-rc.1 < 0.2.0
  if (!pa[4] && pb[4]) return 1;
  return (pa[4] ?? "").localeCompare(pb[4] ?? "");
}

function requireCleanTree() {
  let status;
  try {
    status = git(["status", "--porcelain", "--untracked-files=normal"]);
  } catch {
    refuse("This directory is not a git repository. Commit the customer site to git before upgrading.");
  }
  if (status) refuse(`The working tree has uncommitted changes:\n${status.split("\n").slice(0, 15).map((l) => `  ${l}`).join("\n")}\nCommit or stash them first, so an interrupted upgrade can be undone with \`npm run framework -- abort\`.`);
}

/** Clones `source` at release tag `ref` into `dir` and proves the checkout IS that tag. */
function fetchRelease(source, ref, dir) {
  if (!TAG_RE.test(ref)) refuse(`"${ref}" is not a release tag (expected vMAJOR.MINOR.PATCH, e.g. v0.2.0). Branches and commits are not accepted.`);
  let remote;
  try {
    remote = git(["ls-remote", "--tags", source, `refs/tags/${ref}`, `refs/tags/${ref}^{}`]);
  } catch (e) {
    refuse(`Cannot read release tags from ${source}: ${String(e.stderr ?? e.message).trim().split("\n")[0]}`);
  }
  if (!remote) refuse(`Release tag ${ref} does not exist in ${source}.`);
  const lines = remote.split("\n").map((l) => l.split("\t"));
  const peeled = lines.find(([, r]) => r === `refs/tags/${ref}^{}`);
  if (!peeled) refuse(`${ref} is a lightweight tag. Releases must be annotated tags (git tag -a ${ref} -m "…").`);
  const commit = peeled[0];
  try {
    git(["clone", "--quiet", "--depth", "1", "--branch", ref, "--config", "advice.detachedHead=false", source, dir]);
  } catch (e) {
    refuse(`Could not fetch ${ref}: ${String(e.stderr ?? e.message).trim().split("\n")[0]}`);
  }
  const head = git(["rev-parse", "HEAD"], dir);
  if (head !== commit) refuse(`Checked-out commit ${head} is not the commit tagged ${ref} (${commit}); refusing.`);
  if (flag("verify-signature")) {
    try {
      git(["fetch", "--quiet", "--depth", "1", "origin", `refs/tags/${ref}:refs/tags/${ref}`], dir);
      git(["verify-tag", ref], dir);
    } catch {
      refuse(`The signature on ${ref} could not be verified with your configured keys.`);
    }
  }
  const version = fs.readFileSync(path.join(dir, "VERSION"), "utf8").trim();
  if (`v${version}` !== ref) refuse(`Tag ${ref} contains VERSION ${version}; refusing a mislabelled release.`);
  return { commit, version };
}

function owners(kind) {
  const all8 = (opt("owners") ?? "").split(",").join(" ");
  const content = opt("content-owners");
  const head = "# Generated by `npm run framework -- init` for the ownership arrangement recorded in .all8/ownership.json.\n# CODEOWNERS only REQUESTS reviews. It enforces approval only when branch protection / rulesets\n# require code-owner review, which private repositories get on GitHub Pro, Team or Enterprise.\n";
  if (kind === "all8")
    return `${head}# ALL8-managed: ALL8 reviews framework, deployment and business-fact changes.\n/src/ ${all8}\n/worker/ ${all8}\n/scripts/ ${all8}\n/.github/ ${all8}\n/framework.manifest.json ${all8}\n/sites/*/deploy.json ${all8}\n/sites/*/site.json ${all8}\n${content ? `/sites/*/content/ ${content.split(",").join(" ")}\n` : ""}/sites/*/content/legal/ ${all8}\n`;
  if (kind === "hybrid")
    return `${head}# Hybrid: ALL8 owns framework and deployment; the business owns its facts, legal pages and content.\n/src/ ${all8}\n/worker/ ${all8}\n/scripts/ ${all8}\n/.github/ ${all8}\n/framework.manifest.json ${all8}\n/sites/*/deploy.json ${all8}\n${content ? `/sites/*/site.json ${content.split(",").join(" ")}\n/sites/*/content/ ${content.split(",").join(" ")}\n` : "# Add the business's reviewers with --content-owners to route content reviews to them.\n"}`;
  const customer = content ?? opt("owners");
  return `${head}# Customer-managed: the business (or its developer) owns everything. ALL8 is not a required reviewer.\n${customer ? `* ${customer.split(",").join(" ")}\n` : "# Add the business's GitHub team, e.g.:  * @customer-org/web\n"}`;
}

function init() {
  const [id, name, origin] = positional;
  const ownership = opt("ownership");
  if (!id || !name || !origin || !["all8", "customer", "hybrid"].includes(ownership ?? ""))
    refuse('Usage: init <siteId> "<Public Name>" https://www.example.com --ownership all8|customer|hybrid [--owners @org/team] [--content-owners @org/team]');
  if (ownership !== "customer" && !opt("owners")) refuse("--owners is required for all8 and hybrid ownership: the GitHub users/teams who review framework and deployment changes (e.g. --owners @your-user or @org/team).");
  for (const h of [opt("owners"), opt("content-owners")].filter(Boolean).flatMap((v) => v.split(","))) if (!/^@[A-Za-z0-9-]+(\/[A-Za-z0-9._-]+)?$/.test(h)) refuse(`"${h}" is not a GitHub @user or @org/team handle.`);
  if (fs.existsSync(RECORD)) refuse(`${RECORD} exists: this repository is already initialised.`);
  const version = fs.readFileSync("VERSION", "utf8").trim();
  const others = fs.readdirSync("sites").filter((d) => d !== "demo" && fs.existsSync(path.join("sites", d, "site.json")));
  if (others.length) refuse(`Unexpected site packs in a fresh template: ${others.join(", ")}. Start from a clean template release.`);
  execFileSync("node", ["scripts/new-site.mjs", id, name, origin], { stdio: "inherit" });
  const { manifest, files } = frameworkFiles(".", id);
  for (const f of manifest.templateOnly) fs.rmSync(f, { recursive: true, force: true });
  fs.writeFileSync(
    "README.md",
    `# ${name} website\n\nBuilt on the ALL8 service-business framework v${version}. Site pack: \`sites/${id}/\`. Ownership: **${ownership}** (\`.all8/ownership.json\`, docs/handover.md).\n\n- Setup and launch: CUSTOMER_SETUP.md\n- Content rules for people and AI agents: CLAUDE.md\n- Operations: docs/operations.md\n- Upgrading the framework: UPGRADE_GUIDE.md\n- Known limitations: KNOWN_LIMITATIONS.md\n`,
  );
  fs.mkdirSync(".github", { recursive: true });
  fs.writeFileSync(".github/CODEOWNERS", owners(ownership));
  fs.mkdirSync(".all8", { recursive: true });
  fs.writeFileSync(
    ".all8/ownership.json",
    JSON.stringify(
      {
        arrangement: ownership,
        frameworkReviewers: ownership === "customer" ? [] : (opt("owners") ?? "").split(","),
        contentReviewers: (opt("content-owners") ?? "").split(",").filter(Boolean),
        productionDeployers: "people with write access who can run the 'Deploy production' workflow; set GitHub environment reviewers where the plan supports them (docs/github-setup.md)",
        cloudflareAccount: ownership === "all8" ? "ALL8 account (one project per customer)" : "customer account",
        note: "Edit to match the signed agreement; see docs/handover.md.",
      },
      null,
      2,
    ) + "\n",
  );
  record({ framework: version, release: { tag: `v${version}`, commit: null, source: "template (GitHub 'Use this template')" }, siteId: id, initialisedAt: new Date().toISOString(), upgradedAt: null, files: Object.fromEntries(files.filter((f) => fs.existsSync(f)).map((f) => [f, sha(f)])) });
  console.log(`[framework] initialised ${id} on framework v${version} (${ownership}); ${files.length} framework files recorded in ${RECORD}.`);
  console.log("Next: review .github/CODEOWNERS and .all8/ownership.json, then: npm ci && npm run validate:content && DEPLOYMENT_ENV=preview npm run build");
}

function status() {
  if (!fs.existsSync(RECORD)) refuse("Not initialised (no .all8/framework.json).");
  const rec = readJson(RECORD);
  const { modified, missing } = localChanges(rec);
  console.log(`framework v${rec.framework}${rec.release?.commit ? ` (${rec.release.tag} @ ${rec.release.commit.slice(0, 12)})` : ""} · site ${rec.siteId} · ${Object.keys(rec.files).length} framework files`);
  if (fs.existsSync(JOURNAL)) console.log(`An upgrade was interrupted (${JOURNAL}). Run: npm run framework -- abort`);
  console.log(modified.length || missing.length ? `Local changes to framework files:\n${[...modified.map((f) => `  modified ${f}`), ...missing.map((f) => `  deleted  ${f}`)].join("\n")}` : "No local changes to framework files.");
  process.exitCode = modified.length || missing.length || fs.existsSync(JOURNAL) ? 2 : 0;
}

function upgrade() {
  const [source] = positional;
  const ref = opt("ref");
  if (!source || !ref) refuse("Usage: upgrade <git-url-or-path> --ref vX.Y.Z [--dry-run] [--force] [--verify-signature]");
  if (!fs.existsSync(RECORD)) refuse("Not initialised (no .all8/framework.json).");
  if (fs.existsSync(JOURNAL)) refuse(`A previous upgrade was interrupted (${JOURNAL}). Run \`npm run framework -- abort\` first.`);
  requireCleanTree();
  const rec = readJson(RECORD);
  if (rec.release?.tag === ref) {
    console.log(`[framework] already on ${ref}; nothing to do.`);
    return;
  }
  if (TAG_RE.test(ref) && cmpVersion(ref.slice(1), rec.framework) < 0 && !flag("allow-downgrade")) refuse(`${ref} is older than the installed v${rec.framework}. Downgrades need --allow-downgrade and a manual database review.`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "all8-upgrade-"));
  try {
    const { commit, version } = fetchRelease(source, ref, tmp);
    const { files } = frameworkFiles(tmp, rec.siteId);
    const incoming = Object.fromEntries(files.map((f) => [f, sha(path.join(tmp, f))]));
    const { modified, missing } = localChanges(rec);
    const local = new Set([...modified, ...missing]);

    const removed = Object.keys(rec.files).filter((f) => !(f in incoming));
    // Files the RELEASE changed relative to our recorded baseline (and that are not already identical locally).
    const changed = files.filter((f) => rec.files[f] !== incoming[f] && !(fs.existsSync(f) && sha(f) === incoming[f]));
    // A file new to the framework that already exists locally (customer-created) and differs: collision.
    const collisions = files.filter((f) => !(f in rec.files) && fs.existsSync(f) && sha(f) !== incoming[f]);
    const overwritten = [...local].filter((f) => changed.includes(f) || removed.includes(f));
    const untouchedLocal = [...local].filter((f) => !overwritten.includes(f));
    const blocked = [...overwritten, ...collisions];
    const migrations = files.filter((f) => f.startsWith("worker/migrations/") && !(f in rec.files));

    console.log(`[framework] v${rec.framework} → v${version} (${ref} @ ${commit.slice(0, 12)}): ${changed.length} file(s) to update/add, ${removed.length} to remove.`);
    if (migrations.length) console.log(`New D1 migrations (apply to preview first, then production):\n${migrations.map((m) => `  ${m}`).join("\n")}`);
    if (untouchedLocal.length)
      console.log(`Locally modified framework files this release does not change (kept as-is, still reported by \`status\`, still block future upgrades until resolved):\n${untouchedLocal.map((f) => `  ${f}`).join("\n")}`);
    if (blocked.length && !flag("force"))
      refuse(
        `Upgrade blocked:\n${overwritten.map((f) => `  changed locally and by the release: ${f}`).concat(collisions.map((f) => `  new framework file collides with a local file: ${f}`)).join("\n")}\nMove the change into the site pack or upstream it, or re-run with --force (local copies go to .all8/conflicts/v${rec.framework}/).`,
      );
    if (flag("dry-run")) {
      console.log(changed.map((f) => `  ${f in rec.files ? "update" : "add   "} ${f}`).concat(removed.map((f) => `  remove ${f}`)).join("\n") || "  (no file changes)");
      return;
    }

    // Journal first: if anything below is interrupted, `abort` restores the clean tree.
    fs.writeFileSync(JOURNAL, JSON.stringify({ from: rec.framework, to: version, ref, commit, startedAt: new Date().toISOString() }, null, 2) + "\n");
    for (const f of blocked) {
      if (!fs.existsSync(f)) continue;
      const keep = path.join(".all8/conflicts", `v${rec.framework}`, f);
      fs.mkdirSync(path.dirname(keep), { recursive: true });
      fs.copyFileSync(f, keep);
    }
    if (process.env.ALL8_UPGRADE_FAIL_AFTER) {
      // Test hook: simulate a crash part-way through copying.
      changed.slice(0, Number(process.env.ALL8_UPGRADE_FAIL_AFTER)).forEach((f) => (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.copyFileSync(path.join(tmp, f), f)));
      throw new Error("simulated interruption");
    }
    for (const f of changed) {
      if (customerOwned(f, rec.siteId)) refuse(`Refusing to write customer-owned path ${f}.`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.copyFileSync(path.join(tmp, f), f);
    }
    for (const f of removed) if (!customerOwned(f, rec.siteId)) fs.rmSync(f, { force: true });
    // Baseline = the release's hashes. Local edits the release did not touch therefore remain "modified".
    record({ ...rec, framework: version, release: { tag: ref, commit, source }, previous: { framework: rec.framework, release: rec.release ?? null }, upgradedAt: new Date().toISOString(), files: incoming });
    fs.rmSync(JOURNAL, { force: true });
    console.log(`[framework] now on v${version} (${ref} @ ${commit}). Next: npm ci && npm run typecheck && npm test && npm run validate:content && DEPLOYMENT_ENV=preview npm run build — then review CHANGELOG.md and commit.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function abort() {
  if (!fs.existsSync(JOURNAL)) refuse("No interrupted upgrade to abort.");
  // The upgrade started from a clean, committed tree, so restoring HEAD undoes it completely.
  git(["reset", "--quiet", "--hard", "HEAD"]);
  git(["clean", "-fdq", "--", "."]);
  fs.rmSync(JOURNAL, { force: true });
  console.log("[framework] interrupted upgrade undone; the repository is back at its last commit.");
}

try {
  if (cmd === "init") init();
  else if (cmd === "status") status();
  else if (cmd === "upgrade") upgrade();
  else if (cmd === "abort") abort();
  else refuse("Commands: init | status | upgrade | abort");
} catch (e) {
  console.error(`[framework] ${e instanceof Refusal ? e.message : `failed: ${e.message}. If files were changed, run: npm run framework -- abort`}`);
  process.exitCode = 1;
}
