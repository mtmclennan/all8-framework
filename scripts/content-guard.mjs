// Pull-request safeguard for content edits (run in CI with BASE_REF set).
// Summarises what a change publishes or confirms so a person reviews exactly
// that, and fails on changes that must never come from routine content work.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const base = process.env.BASE_REF ? `origin/${process.env.BASE_REF}` : "HEAD~1";
const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
const show = (ref, file) => {
  try {
    return JSON.parse(execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return undefined;
  }
};
const lines = ["## Content review summary", ""];
const errors = [];
const content = changed.filter((f) => f.startsWith("sites/"));
const framework = changed.filter((f) => /^(src|worker|scripts)\//.test(f));
if (content.length && framework.length) lines.push(`- ⚠️ This change edits **framework code** (${framework.length} files) and **site content** (${content.length} files) together. Framework changes need developer review.`);

for (const f of content.filter((f) => f.endsWith(".json") && fs.existsSync(f))) {
  const after = JSON.parse(fs.readFileSync(f, "utf8"));
  const before = show(base, f);
  const walk = (a, b, at = "") => {
    if (a && typeof a === "object" && "verification" in a && a.verification?.status === "confirmed" && b?.verification?.status !== "confirmed") lines.push(`- ✅ **Confirmed:** \`${f}\`${at ? ` → ${at}` : ""} — source: ${a.verification.source}; note: ${a.verification.note ?? "(none)"}`);
    if (a && typeof a === "object") for (const [k, v] of Object.entries(a)) if (v && typeof v === "object") walk(v, b?.[k], at ? `${at}.${k}` : k);
  };
  walk(after, before);
  if (after.status === "published" && before?.status !== "published") lines.push(`- 🚀 **Publishes:** \`${f}\``);
  if (f.includes("/testimonials/") && !before) lines.push(`- 💬 **New testimonial:** \`${f}\` — confirm written permission exists.`);
  if (f.endsWith("redirects.json")) lines.push(`- ↪️ **Redirects changed:** \`${f}\``);
  if (f.endsWith("theme.css") || f.endsWith("deploy.json")) lines.push(`- 🎨/⚙️ **Design or deployment settings changed:** \`${f}\``);
  if (before?.slug && after.slug && before.slug !== after.slug) errors.push(`${f}: slug changed from "${before.slug}" to "${after.slug}" — create a new entry and add a redirect instead.`);
}
for (const f of changed.filter((f) => f.startsWith("sites/") && f.includes("/content/legal/"))) lines.push(`- ⚖️ **Legal page changed:** \`${f}\` — business approval required.`);
for (const f of changed) if (/\.(env|dev\.vars)$|secret|credential/i.test(f)) errors.push(`${f}: looks like a secrets file — never commit secrets.`);

if (lines.length === 2) lines.push("- No publishing, confirmation, legal or redirect changes.");
for (const e of errors) lines.push(`- ❌ ${e}`);
const out = lines.join("\n");
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + "\n");
process.exit(errors.length ? 1 : 0);
