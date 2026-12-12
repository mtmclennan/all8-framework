// Pre-release checks for the private template repository (RELEASE_CHECKLIST.md).
//   node scripts/release-check.mjs            # files, secrets, customer data, licences
//   node scripts/release-check.mjs --audit    # also runs `npm audit --omit=dev`
// Scans what git would publish (tracked + untracked-but-not-ignored files).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const problems = [];
const notes = [];
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\0")
  .filter((f) => f && fs.existsSync(f));

// 1. Files that must never be in the template.
const forbidden = [
  [/(^|\/)\.dev\.vars$/, "local Worker secrets"],
  [/(^|\/)\.env(\..*)?$/, "environment file"],
  [/\.(sqlite|sqlite3|db)$/, "local database"],
  [/(^|\/)(\.wrangler|\.next|out|node_modules|\.cache)\//, "build or local state"],
  [/^wrangler(\.ops)?\.generated\.json$/, "generated Worker config"],
  [/^\.all8\//, "customer framework record"],
  [/\.(csv|xlsx)$/, "possible lead export"],
  [/\.(pem|key|p12)$/, "private key"],
];
for (const f of files) {
  if (f === ".env.example") continue;
  for (const [re, why] of forbidden) if (re.test(f)) problems.push(`${f}: ${why} must not be published`);
}

// 2. Only the fictitious demo pack ships with the template.
for (const d of fs.readdirSync("sites")) {
  if (!fs.existsSync(path.join("sites", d, "site.json"))) continue;
  const site = JSON.parse(fs.readFileSync(path.join("sites", d, "site.json"), "utf8"));
  if (d !== "demo" || site.demo !== true) problems.push(`sites/${d}: customer site packs belong in the customer's repository, not the template`);
}

// 3. Secrets and personal data in file contents.
const secretPatterns = [
  [/xkeysib-[a-f0-9]{20,}/i, "Brevo API key"],
  [/xsmtpsib-[a-f0-9]{20,}/i, "Brevo SMTP key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, "GitHub token"],
  [/\bsk_live_[A-Za-z0-9]{20,}\b/, "Stripe live key"],
  [/\b0x4AAAAAAA[A-Za-z0-9_-]{10,}\b/, "real Turnstile key (only the documented test keys may be committed)"],
  [/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+/, "Slack webhook URL"],
  [/discord(app)?\.com\/api\/webhooks\/\d+\/[\w-]+/, "Discord webhook URL"],
  [/\b(api[_-]?key|secret|token|password)\b["']?\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{24,}["']/i, "hard-coded credential"],
];
const textExt = /\.(m?[jt]sx?|json|md|css|sql|ya?ml|toml|txt|html|svg|example|mjs|cjs)$|^(\.[a-z]+rc|\.gitignore|\.nvmrc|VERSION|CODEOWNERS)$/i;
for (const f of files) {
  if (!textExt.test(path.basename(f)) || f === "package-lock.json" || f === "scripts/release-check.mjs") continue;
  const text = fs.readFileSync(f, "utf8");
  for (const [re, why] of secretPatterns) if (re.test(text)) problems.push(`${f}: looks like a ${why}`);
}

// 4. Production dependency licences.
const allowed = /^(MIT|ISC|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|0BSD|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|MPL-2\.0|LGPL-3\.0-or-later|Python-2\.0|OFL-1\.1|CC-BY-4\.0)$/; // OFL: bundled web fonts; CC-BY: browserslist data used at build time
// Read from the lockfile so optional platform binaries (sharp's per-OS packages) are covered too.
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const seen = new Map();
for (const [key, info] of Object.entries(lock.packages ?? {})) {
  if (!key || info.dev || info.link) continue;
  const name = key.slice(key.lastIndexOf("node_modules/") + 13);
  if (!seen.has(name)) seen.set(name, info.license ?? "UNKNOWN");
}
const byLicence = {};
for (const [name, lic] of seen) {
  byLicence[lic] = (byLicence[lic] ?? 0) + 1;
  const parts = lic.replace(/[()]/g, "").split(/\s+(?:OR|AND)\s+/);
  const ok = /\bOR\b/.test(lic) ? parts.some((p) => allowed.test(p)) : parts.every((p) => allowed.test(p));
  if (!ok) notes.push(`licence review: ${name} (${lic})`);
}
notes.unshift(`production dependencies: ${seen.size} — ${Object.entries(byLicence).map(([l, n]) => `${l} ${n}`).join(", ")}`);

// 5. Optional: known vulnerabilities in production dependencies.
if (process.argv.includes("--audit")) {
  try {
    execFileSync("npm", ["audit", "--omit=dev", "--audit-level=low"], { stdio: "pipe" });
    notes.push("npm audit (production): no known vulnerabilities");
  } catch (e) {
    problems.push(`npm audit (production) reported issues:\n${String(e.stdout).trim().split("\n").slice(-12).join("\n")}`);
  }
}

// 6. Ignore rules that keep secrets and personal data out of git (in every repository made from the template).
const ignoreProbe = [".dev.vars", ".dev.vars.preview", ".env", ".env.local", "leads.csv", "exports/x.json", "local.sqlite", "x.db", ".wrangler/state/v3/d1/db.sqlite", "key.pem", "wrangler.generated.json"];
for (const f of ignoreProbe) {
  try {
    execFileSync("git", ["check-ignore", "-q", "--no-index", f]);
  } catch {
    problems.push(`.gitignore does not ignore ${f}`);
  }
}
try {
  execFileSync("git", ["check-ignore", "-q", "--no-index", ".env.example"]);
  problems.push(".gitignore ignores .env.example (it must stay committed)");
} catch {
  /* not ignored: correct */
}

// 7. GitHub Actions: third-party actions pinned to commit SHAs; every workflow declares minimal permissions;
//    pull_request workflows never reference secrets.
for (const f of files.filter((x) => /^\.github\/workflows\/.*\.ya?ml$/.test(x))) {
  const text = fs.readFileSync(f, "utf8");
  for (const m of text.matchAll(/uses:\s*([^\s#]+)/g)) if (!m[1].startsWith("./") && !/@[0-9a-f]{40}$/.test(m[1])) problems.push(`${f}: action ${m[1]} is not pinned to a commit SHA`);
  if (!/^permissions:/m.test(text)) problems.push(`${f}: no top-level permissions block`);
  if (/^\s*pull_request(_target)?:/m.test(text) && /secrets\./.test(text)) problems.push(`${f}: runs on pull requests and references secrets`);
  if (/pull_request_target/.test(text)) problems.push(`${f}: pull_request_target runs untrusted code with privileges`);
}

// 8. Versions agree.
const version = fs.readFileSync("VERSION", "utf8").trim();
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
if (pkg.version !== version) problems.push(`VERSION (${version}) and package.json (${pkg.version}) differ`);
if (!fs.readFileSync("CHANGELOG.md", "utf8").includes(`## ${version}`)) problems.push(`CHANGELOG.md has no "## ${version}" section`);

for (const n of notes) console.log(`  note  ${n}`);
for (const p of problems) console.log(`  FAIL  ${p}`);
console.log(`[release-check] v${version}: ${files.length} files scanned, ${problems.length} problem(s).`);
process.exitCode = problems.length ? 1 : 0;
