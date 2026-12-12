# Lead operations: monitoring and recovery

Every inquiry is written to D1 **before** the visitor sees "thank you". Delivery to email or webhooks happens afterwards from an outbox with retries. So a provider outage delays notifications; it does not lose leads. This page is the runbook for that delay.

There is no admin dashboard (deliberately). Everything below is a command run from the customer's repository with your own `wrangler login`.

## What runs on its own

| When | What | Where you see it |
|---|---|---|
| Every 10 minutes | Cron delivers due outbox rows (backoff 2, 4, 8 … 360 min, 12 attempts) | `npm run ops -- status` |
| Hourly | Alert if any delivery failed, or the oldest undelivered lead is older than 60 min | Alert webhook |
| Hourly | Alert if the Worker configuration has problems (missing secret, test Turnstile key in production, …) | Alert webhook |
| Any time | `GET /api/health` with header `x-health-token: <HEALTH_TOKEN>` → 503 when stale or failed | Uptime monitor |

**Alerts never depend on the email provider.** `ALERT_WEBHOOK_URL` posts `{ "text": … }` to Slack, Teams, Discord, Google Chat or ntfy.sh. Use a channel the business or ALL8 actually reads. Pair it with an external uptime monitor on `/api/health`, such as Cloudflare Health Checks, UptimeRobot or Better Stack. If the Worker itself is down, it cannot alert. The monitor is the second, independent signal.

## Commands

```bash
npm run ops -- status                     # counts by destination/status + oldest undelivered age
npm run ops -- failed                     # failed rows: lead id, destination, last error (no personal data)
npm run ops -- show <leadId>              # the lead, its outbox rows and every attempt (PERSONAL DATA)
npm run ops -- pending-age --max 60       # exit code 1 if anything has waited > 60 min (for scripts/CI)
npm run ops -- replay <leadId> [--destination email:internal]
npm run ops -- replay --all-failed [--destination webhook]
npm run ops -- replay <leadId> --resend --destination email:internal   # re-send something already delivered
npm run ops -- export --out leads.csv [--since 2027-01-01]              # PERSONAL DATA
npm run ops -- reconcile                  # needs BREVO_API_KEY in your shell; see below
npm run ops -- erase <leadId> --confirm <leadId>                        # permanent; erasure requests
```

`--remote` (the default) uses the production database, and `--target preview` switches it. `--local` uses the local database that `wrangler dev` uses. The command writes its own `wrangler.ops.generated.json`, so it never disturbs a running dev server or deploy.

## Recovering from an outage

1. **Confirm the scope:** run `npm run ops -- status` and `npm run ops -- failed`. Errors such as `HTTP 5xx`, `timeout` and `rate_limited` are provider-side and retry on their own. `auth_failed` (401/403) and `not_configured` need you.
2. **Fix the cause.** For example, rotate the key with `npx wrangler secret put BREVO_API_KEY -c wrangler.generated.json`, or fix the sender, webhook URL or quota. Check `/api/health` until `problems` is empty.
3. **Let retries finish, or replay.** Pending rows deliver on the next cron run once the cause is fixed. Rows that reached `failed` (12 attempts, about 2.5 days, or a non-retryable error) need `replay --all-failed`. A replay resets attempts and issues a **new** idempotency key, because it is a deliberate re-send.
4. **Verify:** `status` shows nothing pending. Spot-check one lead with `show`.
5. **Tell the business** if notifications were late. The export gives them the list.

## Duplicates and Brevo (what "delivered" means)

- The Worker sends Brevo an `idempotencyKey` (a UUID stored per outbox row and reused on every retry of that row). Brevo deduplicates repeats of the same key for **30 minutes**. A retry within that window that Brevo reports as a duplicate is recorded as delivered (`deduplicated_by_provider`).
- Retries after 30 minutes are outside Brevo's window. If Brevo accepted a message but the response was lost (timeout), a later retry can send a second copy. **Delivery is at-least-once, not exactly-once.** A rare duplicate notification is the accepted trade-off against a lost lead (DECISIONS D-026).
- "Delivered" means Brevo **accepted** the message (`provider_ref` = Brevo message id). It does not mean it reached the inbox. `reconcile` asks Brevo's event log what happened to recently accepted emails and records `delivered`, `bounced`, `blocked`, `spam` or `deferred` in `provider_status`. For a bounce, fix the address, then `replay <leadId> --resend --destination email:internal`.
- The attempt history (`outbox_attempts`) records every try, its outcome, error and provider reference. It is the audit trail when a business asks "did you send it?"

## Preview environments and real email

Previews simulate every delivery (logged only) unless `deploy.json → preview.liveEmail: true`. Live preview email sends **only** to addresses in the `TEST_RECIPIENTS` secret. An acknowledgment to any other address is withheld and recorded as `withheld_unauthorized_recipient`. Internal notifications are withheld unless every `NOTIFY_EMAIL_TO` address is authorized. Production rejects the setting.

## Exports and personal data

`show` and `export` print personal data. Run them only on a trusted machine. `export` refuses to write inside the repository unless the path is git-ignored. `.gitignore` covers `*.csv`, `*.xlsx`, `exports/`, `*.sqlite`, `*.db`, `.env*` and `.dev.vars*`, and the release check re-verifies those rules. Delete exports when done. The CSV neutralises spreadsheet formulas (`=`, `+`, `-`, `@`) so an attacker-controlled form field cannot execute in Excel.

## Retention

Leads older than `retentionDays` (deploy.json; production default 730, preview 30) are purged by the cron together with their outbox rows, attempt history and uploaded files.

Leads past retention, and their uploads, are deleted automatically (above). To erase one person's inquiry on request, use `npm run ops -- erase <leadId> --confirm <leadId>`. Find the id with `export` or `show`. The command removes the lead, its deliveries, its attempt history and its acknowledgment reservation. Its uploads go with the next cron run, once they are 24 hours old. Emails already delivered to the business's inbox are outside the system: tell the business to delete them too. Time Travel (below) can still restore an erased row for its retention window. Say so in the reply to the person if the business's policy requires it.

## Backups and restoring

**D1 Time Travel** is always on. It restores a database to any minute in the last **30 days on Workers Paid, 7 days on Workers Free** (Cloudflare D1 limits; check the current figures). A restore overwrites the database **in place** and returns a bookmark that undoes it.

```powershell
npx wrangler d1 time-travel info <database-name>                                   # current bookmark: write it down first
npx wrangler d1 time-travel restore <database-name> --timestamp=2027-03-01T14:20:00Z
# undo: npx wrangler d1 time-travel restore <database-name> --bookmark=<bookmark printed before>
```

**Logical backups** go beyond the Time Travel window, or into the business's own storage. `npx wrangler d1 export <database-name> --remote --output=<path outside the repo>\leads-YYYYMMDD.sql`. The file is personal data: encrypt it at rest and keep it only as long as the retention policy allows.

**Rehearse restores into a separate database, never straight into production:**

```powershell
npx wrangler d1 create all8-framework-demo-dev-restore-test
npx wrangler d1 execute all8-framework-demo-dev-restore-test --remote --file=<backup>.sql
npx wrangler d1 execute all8-framework-demo-dev-restore-test --remote --command "SELECT COUNT(*) AS leads FROM leads"
npx wrangler d1 delete all8-framework-demo-dev-restore-test
```

R2 uploads are not covered by D1 backups. They are short-lived by design: 14-day links and the lead's retention period. Losing them loses attachments, not leads.

## Deployment rollback

```powershell
npx wrangler deployments list -c wrangler.generated.json      # recent deployments and their versions
npx wrangler rollback -c wrangler.generated.json              # previous version; or: rollback <version-id>
```

Rollback restores the Worker **and** its static assets. It does **not** undo D1 migrations. Migrations are additive (UPGRADE_GUIDE.md), so the previous version keeps working. Check `/api/health` and submit a test lead after rolling back.

## Credential rotation

Rotate on a schedule agreed with the business (at least yearly), on any staff or agency change, at handover, and immediately after suspected exposure. Pipe values in so they never appear on screen or in shell history (docs/live-validation.md, "Handling secrets").

| Secret | How | Side effects |
|---|---|---|
| `BREVO_API_KEY` | create a new key in Brevo → `secret put` → test lead → delete the old key | none |
| `TURNSTILE_SECRET` | Turnstile → widget → rotate secret (Cloudflare keeps the old one valid for a grace period) → `secret put` | none if done inside the grace period |
| `HASH_SALT` | `secret put` a new random value | acknowledgment throttle and hashed IPs restart; **signed upload links already sent stop working** (rotate after links expire, 14 days, or accept that) |
| `HEALTH_TOKEN` | `secret put`, update the uptime monitor | monitor fails until updated |
| `ALERT_WEBHOOK_URL` | create a new webhook, `secret put`, revoke the old one | send a test alert (`/api/health` problems or a failed test delivery) |
| `LEAD_WEBHOOK_SECRET` | coordinate with the receiver; deploy both sides | deliveries fail (and retry) until both match |
| `SCANNER_SECRET` | update scanner and Worker together | scans fail closed; files wait in quarantine |
| Cloudflare API token (GitHub) | create a new scoped token → update the repository/environment secret → revoke the old one | — |

## Framework upgrade recovery

Upgrades require a clean, committed working tree. If one is interrupted (crash, closed terminal), `npm run framework -- status` reports it and further upgrades are refused. Then:
- `npm run framework -- abort` returns the repository to its last commit; or
- after an upgrade has finished but before deploying, `git reset --hard HEAD`.

Once deployed, roll back the Worker (above) and revert the upgrade commit. Details: UPGRADE_GUIDE.md.

## Offboarding

Follow docs/handover.md ("Ending an engagement"): final export for the business, revoke ALL8 access, rotate every secret ALL8 knew, then delete the Worker, D1 database, R2 bucket and Turnstile widget after the agreed notice period. Record the dates.

