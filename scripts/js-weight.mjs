// Compressed JavaScript each page loads, from a static build (budget: ~150 KB gz; KNOWN_LIMITATIONS.md).
//   node scripts/js-weight.mjs [out] [/page …]      (defaults: out, every *.html in out/)
// Counts <script src> and modulepreload files; skips <script noModule> (legacy polyfills modern browsers ignore).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const out = process.argv[2] ?? "out";
const pages = process.argv.slice(3).length
  ? process.argv.slice(3)
  : fs.readdirSync(out, { recursive: true }).filter((f) => String(f).endsWith(".html") && !String(f).startsWith("_")).map((f) => "/" + String(f).replace(/\\/g, "/").replace(/(index)?\.html$/, "")).map((p) => p.replace(/\/$/, "") || "/");
let worst = 0;
for (const p of pages.sort()) {
  const file = path.join(out, p === "/" ? "index.html" : `${p}.html`);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, "utf8");
  const srcs = [...new Set([...html.matchAll(/<(?:script|link)\b([^>]*)>/g)].filter((m) => !/noModule/i.test(m[1])).map((m) => m[1].match(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/)?.[1]).filter(Boolean))];
  const total = srcs.reduce((n, s) => n + zlib.gzipSync(fs.readFileSync(path.join(out, s)), { level: 9 }).length, 0);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].reduce((n, m) => n + zlib.gzipSync(m[1]).length, 0);
  worst = Math.max(worst, total);
  console.log(`${p.padEnd(48)} ${(total / 1024).toFixed(1).padStart(6)} KB gz JS (${srcs.length} files) + ${(inline / 1024).toFixed(1)} KB inline`);
}
console.log(`\nLargest: ${(worst / 1024).toFixed(1)} KB gz (budget ≈ 150 KB)`);
process.exitCode = worst > 150 * 1024 ? 1 : 0;
