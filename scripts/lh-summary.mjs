// Medians from a folder of Lighthouse JSON reports (docs/live-validation.md, step P2).
//   node scripts/lh-summary.mjs <folder>
// Groups reports by final URL and label (the file name prefix before "__run").
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) {
  console.error("Usage: node scripts/lh-summary.mjs <folder-of-lighthouse-json>");
  process.exit(1);
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const groups = new Map();
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  if (r.runtimeError || r.categories?.performance?.score == null) {
    console.log(`skip ${f}: ${r.runtimeError?.code ?? "no score"}`);
    continue;
  }
  const label = f.split("__run")[0];
  const a = r.audits;
  const g = groups.get(label) ?? [];
  g.push({ score: r.categories.performance.score * 100, lcp: a["largest-contentful-paint"].numericValue / 1000, cls: a["cumulative-layout-shift"].numericValue, tbt: a["total-blocking-time"].numericValue, fcp: a["first-contentful-paint"].numericValue / 1000 });
  groups.set(label, g);
}
console.log("| Page / condition | Runs | Score | LCP s | CLS | TBT ms | FCP s | Budget (≥95, ≤2.5 s, ≤0.1) |");
console.log("|---|---|---|---|---|---|---|---|");
for (const [label, runs] of [...groups].sort()) {
  const m = (k) => median(runs.map((r) => r[k]));
  const ok = m("score") >= 95 && m("lcp") <= 2.5 && m("cls") <= 0.1;
  console.log(`| ${label} | ${runs.length} | ${Math.round(m("score"))} | ${m("lcp").toFixed(2)} | ${m("cls").toFixed(3)} | ${Math.round(m("tbt"))} | ${m("fcp").toFixed(2)} | ${ok ? "met" : "**missed**"} |`);
}
