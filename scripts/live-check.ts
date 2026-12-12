// Read-only checks against a DEPLOYED preview (docs/live-validation.md, step C4).
//
//   npm run live:check -- https://all8-framework-demo-dev-preview.<subdomain>.workers.dev [--rate-limit]
//
// Optional: HEALTH_TOKEN in the environment for the detailed health check (the
// value is never printed). Sends no lead that could be stored: every POST is
// either rejected by the schema or lacks a Turnstile token (expects 403/429).
import { readFileSync } from "node:fs";

const base = process.argv[2]?.replace(/\/$/, "");
if (!base || !/^https:\/\//.test(base)) {
  console.error("Usage: npm run live:check -- https://<preview-host> [--rate-limit]");
  process.exit(1);
}
const siteId = process.env.SITE_ID ?? "demo";
const redirects = JSON.parse(readFileSync(`sites/${siteId}/redirects.json`, "utf8")) as { redirects: Array<{ from: string; to: string }>; gone: string[] };
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
// If the preview is behind Cloudflare Access, pass a service token via the environment (never printed).
const access: Record<string, string> =
  process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET ? { "CF-Access-Client-Id": process.env.CF_ACCESS_CLIENT_ID, "CF-Access-Client-Secret": process.env.CF_ACCESS_CLIENT_SECRET } : {};
const get = (p: string, init: RequestInit = {}) => fetch(base + p, { redirect: "manual", ...init, headers: { ...access, ...(init.headers as Record<string, string> | undefined) } });

const home = await get("/");
const html = await home.text();
check("home 200", home.status === 200, String(home.status));
check("X-Robots-Tag noindex on preview", /noindex/.test(home.headers.get("x-robots-tag") ?? ""), home.headers.get("x-robots-tag") ?? "missing");
check("meta robots noindex", /<meta name="robots" content="noindex/.test(html));
check("Content-Security-Policy header", Boolean(home.headers.get("content-security-policy")));
check("X-Content-Type-Options nosniff", home.headers.get("x-content-type-options") === "nosniff");
check("Referrer-Policy set", Boolean(home.headers.get("referrer-policy")));
const robots = await (await get("/robots.txt")).text();
check("robots.txt disallows all on preview", /Disallow: \/\s*$/m.test(robots) && !/Sitemap:/.test(robots));
const asset = html.match(/\/_next\/static\/[^"']+\.js/)?.[0];
if (asset) {
  const a = await get(asset);
  check("static JS cached immutably", /immutable/.test(a.headers.get("cache-control") ?? ""), a.headers.get("cache-control") ?? "");
  check("static JS compressed", /br|gzip/.test(a.headers.get("content-encoding") ?? ""), a.headers.get("content-encoding") ?? "none");
}
check("unknown URL → 404", (await get("/definitely-not-a-page-xyz")).status === 404);
for (const g of redirects.gone.slice(0, 2)) check(`removed URL ${g} → 410`, (await get(g)).status === 410);
for (const r of redirects.redirects.slice(0, 2)) {
  const res = await get(r.from);
  check(`legacy ${r.from} → 301 ${r.to}`, res.status === 301 && (res.headers.get("location") ?? "").endsWith(r.to), `${res.status} ${res.headers.get("location") ?? ""}`);
}

const health = await get("/api/health");
check("public /api/health 200", health.status === 200, String(health.status));
if (process.env.HEALTH_TOKEN) {
  const d = await get("/api/health", { headers: { "x-health-token": process.env.HEALTH_TOKEN } });
  const body = (await d.json()) as { env?: string; problems?: Array<{ code: string }>; delivery?: unknown };
  check("detailed health: env preview, no configuration problems", d.status === 200 && body.env === "preview" && body.problems?.length === 0, `status ${d.status}; problems: ${(body.problems ?? []).map((p) => p.code).join(",") || "none"}`);
  check("detailed health reports delivery state", Boolean(body.delivery));
} else console.log("SKIP detailed health (set HEALTH_TOKEN in this shell to include it)");

const host = new URL(base).host;
const lead = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ submissionId: crypto.randomUUID(), formType: "contact", name: "Live Check", email: "live-check@example.com", message: "Automated live check — must be rejected.", consent: { contact: true }, ...extra });
const post = (body: string, origin = `https://${host}`) => fetch(`${base}/api/leads`, { method: "POST", headers: { ...access, "content-type": "application/json", origin }, body });
check("foreign Origin rejected", [403, 400].includes((await post(lead(), "https://evil.example")).status));
check("invalid submission → 400 with field errors", (await post(JSON.stringify({ formType: "contact" }))).status === 400);
const noToken = await post(lead());
check("valid submission WITHOUT Turnstile token → 403 (Turnstile enforced)", noToken.status === 403, `got ${noToken.status}${noToken.status === 200 ? " — TURNSTILE_SECRET is not set on this preview" : ""}`);
check("bogus Turnstile token → 403", (await post(lead({ turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" }))).status === 403);

if (process.argv.includes("--rate-limit")) {
  // The binding allows 5 per 60 s per IP (eventually consistent): expect a 429 within ~15 tries.
  let first429 = 0;
  for (let i = 1; i <= 20 && !first429; i++) if ((await post(lead())).status === 429) first429 = i;
  check("rate limiting returns 429", first429 > 0, first429 ? `first 429 at request ${first429}` : "no 429 in 20 requests");
}

console.log(`\n${pass} passed, ${fail} failed (${base})`);
process.exitCode = fail ? 1 : 0;
