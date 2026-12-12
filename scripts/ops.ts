// Operations CLI for lead delivery. Runs SQL against the site's D1 database
// through wrangler (your own Cloudflare login; no extra credentials stored).
//
//   npm run ops -- <command> [--remote|--local] [--target preview|production]
//   (--remote is the default and targets production; --local targets the preview database `wrangler dev` uses.
//    SITE_ID is needed only in the framework repo; customer repos record their site at init.)
//
// Commands
//   status                      delivery counts by destination/status + oldest pending age
//   failed [--limit 50]         failed deliveries (no personal data)
//   show <leadId>               one lead: record, outbox rows, attempt history (contains personal data)
//   replay <leadId> [--destination email:internal] | replay --all-failed
//                               re-queue failed/pending deliveries after fixing the cause (new idempotency key)
//   replay <leadId> --resend --destination email:internal
//                               deliberately re-send an already-delivered email (e.g. reconcile shows a bounce)
//   export --out leads.csv [--since 2027-01-01]
//                               CSV export of leads (contains personal data — handle accordingly)
//   pending-age [--max 60]      exit 1 if the oldest undelivered lead is older than --max minutes
//   erase <leadId> --confirm <leadId>   permanently delete one lead (erasure request)
//   reconcile                   ask Brevo what happened to accepted emails (needs BREVO_API_KEY in your shell)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { resolveSiteId } from "../src/lib/content/repository.ts";
import { flattenLead, Q, toCsv } from "../src/lib/ops/queries.ts";

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1]!.startsWith("--") ? args[i + 1] : "true") : undefined;
};
const where = flag("local") ? "--local" : "--remote";
// --local defaults to the preview target (the database `wrangler dev` uses); --remote defaults to production.
const target = flag("target") ?? (where === "--local" ? "preview" : "production");
// Separate config file, so running ops never rewrites the wrangler.generated.json a dev server or deploy is using.
const OPS_CONFIG = "wrangler.ops.generated.json";
const id = resolveSiteId();

function d1<T = Record<string, unknown>>(sql: string | string[]): T[] {
  execFileSync("node", ["--no-warnings", "scripts/deploy-config.ts", target, OPS_CONFIG], { stdio: "ignore", env: { ...process.env, SITE_ID: id } });
  const command = Array.isArray(sql) ? sql.join(";\n") : sql;
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", "-c", OPS_CONFIG, where, "--json", "--command", command], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const parsed = JSON.parse(out) as Array<{ results: T[] }>;
  return parsed.flatMap((p) => p.results ?? []);
}
const minutesSince = (iso: string | null | undefined) => (iso ? Math.round((Date.now() - Date.parse(iso)) / 60_000) : null);

switch (cmd) {
  case "status": {
    console.table(d1(Q.status));
    const [p] = d1<{ pending: number; oldest_received: string | null }>(Q.pendingAge);
    console.log(`Undelivered: ${p?.pending ?? 0}; ${p?.oldest_received ? `oldest received ${minutesSince(p.oldest_received)} min ago` : "nothing waiting"}`);
    break;
  }
  case "failed":
    console.table(d1(Q.failed(Number(flag("limit") ?? 50))));
    break;
  case "show": {
    const leadId = args[1]!;
    const [lead] = d1<{ payload: string }>(Q.show(leadId));
    if (!lead) {
      console.error("No such lead (it may have been purged by retention).");
      process.exit(1);
    }
    console.log(JSON.stringify({ ...lead, payload: JSON.parse(lead.payload) }, null, 2));
    console.table(d1(Q.showOutbox(leadId)));
    console.table(d1(Q.showAttempts(leadId)));
    break;
  }
  case "erase": {
    // Irreversible. Requires the id twice so a pasted command cannot erase the wrong lead.
    const leadId = args[1]!;
    if (flag("confirm") !== leadId) throw new Error("Erasing is permanent. Repeat the id: npm run ops -- erase <leadId> --confirm <leadId>");
    const [r] = d1<{ erased: number }>(Q.erase(leadId));
    if (!r?.erased) {
      console.error("No such lead (already erased or purged by retention).");
      process.exitCode = 1;
    } else console.log("Lead, deliveries and attempt history erased. Its uploads are deleted by the next cron run (≤ 10 minutes after they are 24 h old). Time Travel can still restore it for its retention window (docs/operations.md).");
    break;
  }
  case "replay": {
    const all = flag("all-failed") === "true";
    const leadId = all ? undefined : args[1];
    const [r] = d1<{ requeued: number }>(Q.replay({ leadId, destination: flag("destination"), allFailed: all, resend: flag("resend") === "true" }));
    const n = r?.requeued ?? 0;
    if (!n) {
      console.log("Nothing re-queued: no failed or pending deliveries matched. Already-delivered rows are only re-sent with --resend (one lead, one --destination).");
      process.exitCode = 1;
    } else console.log(`Re-queued ${n} deliver${n === 1 ? "y" : "ies"}. The Worker sends on its next run (≤ 10 minutes). Check with: npm run ops -- status`);
    break;
  }
  case "export": {
    const out = flag("out");
    if (!out) throw new Error("--out <file.csv> is required");
    // Lead exports are personal data: never write one where git could pick it up.
    const abs = path.resolve(out);
    const repo = path.resolve(".");
    if (abs.startsWith(repo + path.sep)) {
      let ignored = false;
      try {
        execFileSync("git", ["check-ignore", "-q", abs]);
        ignored = true;
      } catch {
        ignored = false;
      }
      if (!ignored) throw new Error(`Refusing to write personal data to ${out} inside the repository where git would track it. Write it outside the repository (e.g. --out ~/Desktop/leads.csv).`);
    }
    const rows = d1<{ id: string; received_at: string; form_type: string; payload: string }>(Q.exportLeads(flag("since"))).map(flattenLead);
    fs.writeFileSync(out, toCsv(rows), { mode: 0o600 });
    console.log(`Wrote ${rows.length} lead(s) to ${out}. This file contains personal information; store and delete it according to the privacy policy.`);
    break;
  }
  case "pending-age": {
    const max = Number(flag("max") ?? 60);
    const [p] = d1<{ pending: number; oldest_received: string | null }>(Q.pendingAge);
    const age = minutesSince(p?.oldest_received) ?? 0;
    console.log(`oldest undelivered: ${age} min (${p?.pending ?? 0} pending)`);
    process.exit(age > max ? 1 : 0);
    break;
  }
  case "reconcile": {
    const key = process.env.BREVO_API_KEY;
    if (!key) throw new Error("Set BREVO_API_KEY in your shell for this command (never commit it).");
    const rows = d1<{ id: number; provider_ref: string }>(Q.acceptedEmails);
    let changed = 0;
    for (const r of rows) {
      const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?messageId=${encodeURIComponent(r.provider_ref)}&limit=10`, { headers: { "api-key": key, accept: "application/json" } });
      if (!res.ok) continue;
      const events = ((await res.json()) as { events?: Array<{ event: string }> }).events ?? [];
      const names = new Set(events.map((e) => e.event));
      const status = names.has("hardBounces") || names.has("softBounces") ? "bounced" : names.has("blocked") ? "blocked" : names.has("spam") ? "spam" : names.has("delivered") ? "delivered" : names.has("deferred") ? "deferred" : undefined;
      if (status) {
        d1(Q.setProviderStatus(r.id, status));
        changed++;
      }
    }
    console.log(`Checked ${rows.length} accepted email(s); updated ${changed}.`);
    break;
  }
  default:
    console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).map((l) => l.slice(3)).join("\n"));
}
