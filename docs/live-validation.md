# Live validation runbook (Windows PowerShell)

Validates a framework release against real Cloudflare, Brevo and Google services using **isolated test resources**. The ALL8 operator runs every command marked **▶ you run** on their own computer with their own logins. Nobody else (including Claude) sees credentials. Results (pass/fail lines, tables, version ids; never secret values or lead contents) go into the results table at the end and then into VERIFICATION.md.

**Ground rules**
- Every Cloudflare resource is named `all8-framework-demo-dev…`. Do not touch any existing ALL8 or customer Worker, zone, database, bucket or DNS record.
- The site is the **fictitious demo pack**, deployed to a `*.workers.dev` preview. It is `noindex` and can never be deployed to production.
- Configuration changes live on a local branch `validation/live-dev`, which is **never pushed or merged**.
- No paid features without approval. The only billing-relevant items are R2 (needs a payment method on file, even within the free allowance) and Cloudflare Images. Both are optional (phase C8). Check *Billing* in the dashboard before and after.
- Email goes **only** to addresses you authorise in `TEST_RECIPIENTS`. GA4/GTM use a **new test property and container**, never ALL8's production ones. No ad campaigns.
- Stop and write down what happened if anything behaves unexpectedly. Don't work around it.

Time: about 3–4 hours in total, in phases you can do on different days. Order: A → C → B → G → P. A11y has its own script (docs/accessibility-test-script.md).

---

## Handling secrets in PowerShell

- **Generated secrets** (salt, tokens): create and pipe them straight in, so they are never shown.
  ```powershell
  $v = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
  $v | npx wrangler secret put HASH_SALT -c wrangler.generated.json
  Remove-Variable v
  ```
- **Secrets you copy from a dashboard** (Brevo key, Turnstile secret, webhook URL): copy the value, then pipe the clipboard and clear it.
  ```powershell
  Get-Clipboard | npx wrangler secret put BREVO_API_KEY -c wrangler.generated.json
  Set-Clipboard -Value ' '
  ```
  (Alternatively run `secret put` without a pipe and paste at the prompt. If your terminal *displays* what you paste, run `cls` afterwards and use the pipe form next time.)
- **Secrets a tool reads from the shell** (`ops reconcile`, `brevo:probe`, `live:check`): set them for this window only, then remove them.
  ```powershell
  $env:BREVO_API_KEY = Get-Clipboard; Set-Clipboard -Value ' '
  # … run the command …
  Remove-Item Env:BREVO_API_KEY
  ```
- Values you need again later (HEALTH_TOKEN) go into your password manager, not a file in the repo.
- Don't run `Start-Transcript` while doing this. Don't paste terminal output that contains a secret into chat or tickets. None of the framework's commands print one.

---

## Phase A — Set up the isolated preview

**A1. Get the code and check it locally.** ▶ you run
```powershell
cd ~\ALL8
git clone .\all8-framework-v0.1.0-rc.2.bundle all8-framework     # from the delivered bundle
cd all8-framework
node --version                                                   # v24.x (or 22.19+)
npm ci
npm test; npm run typecheck; npm run lint
```
All three must pass before anything goes live.

**A2. Sign in to Cloudflare and confirm the account.** ▶ you run
```powershell
npx wrangler login            # browser opens; approve for the account you intend to use
npx wrangler whoami           # shows the account name and id: confirm it is the right one
```
In the dashboard, note your **workers.dev subdomain** (Workers & Pages → Overview, right-hand side).

**A3. Create the isolated resources.** ▶ you run
```powershell
git switch -c validation/live-dev
npx wrangler d1 create all8-framework-demo-dev-preview-leads     # copy the database_id it prints
```
- **Turnstile** (dashboard → Turnstile → Add widget): name `all8-framework-demo-dev`; hostname `all8-framework-demo-dev-preview.<subdomain>.workers.dev`; mode *Managed*. Keep the **site key** (public) for A4. The **secret key** goes into A5.
- **Alert webhook** (for C5/B7): a test Slack/Teams/Discord channel webhook, or an ntfy.sh topic with an unguessable name. You will see alerts there.

**A4. Point the demo pack at these resources** (public ids only). ▶ you run
```powershell
node scripts/live-dev-config.mjs --d1 <database_id> --subdomain <subdomain> --turnstile-site-key <site key>
$env:SITE_ID = "demo"; $env:DEPLOYMENT_ENV = "preview"
npm run deploy:config -- preview
npx wrangler d1 migrations apply DB --remote -c wrangler.generated.json     # 0001, 0002, 0003
```

**A5. Set the Worker secrets** (handling rules above). ▶ you run
| Secret | Value |
|---|---|
| `HASH_SALT` | generated |
| `HEALTH_TOKEN` | generated; also save it in your password manager |
| `TURNSTILE_SECRET` | the widget's secret key (clipboard) |
| `ALERT_WEBHOOK_URL` | the test webhook (clipboard) |

`secret put` creates the Worker if it does not exist yet. That is expected.

**A6. Build, check, deploy.** ▶ you run
```powershell
npm run build                                   # [postbuild] … 0 error(s)
npm run preflight -- preview --remote           # 0 errors; lists any missing secret by name
npx wrangler deploy -c wrangler.generated.json --message "validation A6"
```
Open the URL it prints. The demo site appears with a "review" banner and the privacy notice.

**A7. Optional: keep the public out.** Worker → Settings → Domains & Routes → workers.dev → enable **Cloudflare Access** (Zero Trust free plan). For scripted checks, create a service token and put its id and secret in `$env:CF_ACCESS_CLIENT_ID` and `$env:CF_ACCESS_CLIENT_SECRET` (`live:check` sends them). Turn Access off only for the Lighthouse runs in phase P, then on again.

---

## Phase C — Cloudflare platform

**C1. Automated checks.** ▶ you run
```powershell
$env:HEALTH_TOKEN = '<paste from password manager>'
npm run live:check -- https://all8-framework-demo-dev-preview.<subdomain>.workers.dev --rate-limit
Remove-Item Env:HEALTH_TOKEN
```
This covers:
- static assets, security headers, immutable caching and compression;
- `noindex` (header, meta, robots.txt);
- 404, 410 and 301 responses;
- public and detailed health, with no configuration problems;
- origin check, schema rejection, Turnstile enforced (no token and bogus token → 403);
- rate limiting (429).

Paste the summary lines into the results table.

**C2. A real lead through Turnstile and D1.** In Chrome, open `/contact`, pass the Turnstile widget and submit a short message, using an address you control in the email field. Then ▶ you run:
```powershell
npm run ops -- status --target preview
npm run ops -- show <leadId> --target preview      # PERSONAL DATA: look, don't paste
```
Get the lead id from `ops -- export --target preview --out $HOME\Desktop\leads.csv`, then delete that file. Expected: the lead is stored; `email:internal` and `email:ack` are **delivered** with note `simulated`, because live email is off until phase B.

**C3. Scheduled processing.** ▶ you run `npx wrangler tail all8-framework-demo-dev-preview --format pretty`. Within 10 minutes an `outbox_run` log line appears, every 10 minutes. Stop with Ctrl+C.

**C4. Persistence across deploys.** Redeploy (`npx wrangler deploy -c wrangler.generated.json --message "validation C4"`), then run `ops -- status --target preview`. The C2 lead is still there.

**C5. Configuration alerts.** Done in B2. Live email is switched on there *before* `TEST_RECIPIENTS` exists, so detailed health shows `test_recipients_missing`. At the next cron run in minutes 00–09 of an hour, the alert webhook receives "Configuration problems…". Delivery alerts (failed/stale) are covered in B7. Neither needs email to work.

**C6. Secrets.** ▶ `npx wrangler secret list -c wrangler.generated.json`. It shows names only. Detailed health shows `problems: []`.

**C7. Rollback.** ▶ you run
```powershell
npx wrangler deployments list -c wrangler.generated.json
npx wrangler rollback -c wrangler.generated.json --message "validation C7 rollback"
npm run live:check -- https://all8-framework-demo-dev-preview.<subdomain>.workers.dev
npx wrangler deploy -c wrangler.generated.json --message "validation C7 forward"
```
Expected: the rollback takes effect within seconds, live:check passes on the old version, and the redeploy restores the current one.

**C8. R2 + Images (only if you approve the billing requirements).** Dashboard → R2 → enable (payment method required) and Images (check the free allowance on the Billing page). ▶ you run
```powershell
npx wrangler r2 bucket create all8-framework-demo-dev-uploads
node scripts/live-dev-config.mjs --d1 <id> --subdomain <sub> --turnstile-site-key <key> --uploads images
npm run deploy:config -- preview; npm run build; npx wrangler deploy -c wrangler.generated.json --message "validation C8"
```
Submit `/request-a-quote` with:
- (a) a phone photo **with location data**: Windows → file Properties → Details shows GPS;
- (b) a `.txt` file renamed to `.jpg`: rejected in the form;
- (c) a >40-megapixel image (optional): rejected.

Then repeat with `--uploads documents` and a small PDF. The PDF stays "awaiting a security scan" because no scanner is configured, and that is the correct, fail-closed result. Live email (phase B) is needed to receive the signed link. Download the photo and check Properties → Details: **no GPS, no camera data**, WebP format.

---

## Phase B — Brevo (live email to authorised recipients only)

**B1.**
- Use a Brevo account or sub-account you authorise for testing, with a **verified sender** on a domain you control.
- Create a **new API key** named `all8-framework-demo-dev`. If your Brevo plan offers "Authorised IPs", leave it off, because Workers egress IPs vary.
- Choose 1–3 test inboxes you control. These are the *only* recipients.

**B2. Turn on live email for the preview.** ▶ you run
```powershell
node scripts/live-dev-config.mjs --d1 <id> --subdomain <sub> --turnstile-site-key <key> --live-email --notify-to <test inbox 1> --notify-from <verified sender> [--uploads …]
npm run deploy:config -- preview
Get-Clipboard | npx wrangler secret put BREVO_API_KEY -c wrangler.generated.json; Set-Clipboard -Value ' '
npm run build; npx wrangler deploy -c wrangler.generated.json --message "validation B2"
```
**C5 check:** detailed health now lists `test_recipients_missing`. Wait for the next hourly configuration alert at the webhook (cron, minutes 00–09). Then authorise the recipients:
```powershell
'<inbox1>,<inbox2>' | npx wrangler secret put TEST_RECIPIENTS -c wrangler.generated.json
```
Detailed health must now show no `test_recipients_missing`, `live_email_unconfigured` or `notify_not_authorized` problem.

**B3. Where does Brevo read `idempotencyKey`?** This sends at most 6 probe emails to one inbox. ▶ you run
```powershell
$env:BREVO_API_KEY = Get-Clipboard; Set-Clipboard -Value ' '
$env:BREVO_SENDER = '<verified sender>'; $env:PROBE_TO = '<test inbox 1>'
npm run brevo:probe
Remove-Item Env:BREVO_API_KEY
```
Record the three result lines, and how many probe emails actually arrived (expect 4 if exactly one placement works). If only one placement is honoured, tell Claude and the adapter will send only that one.

**B4. Notification and acknowledgment.** Submit `/contact` with **test inbox 2** as the visitor's email. Expect:
- an internal notification at inbox 1;
- an acknowledgment at inbox 2;
- `ops -- show <leadId> --target preview` with both rows `delivered`, a `provider_ref` = Brevo message id, and the attempt history.

Then submit with an address that is **not** authorised, such as `nobody@example.com`. The acknowledgment must be **withheld**: the row is `delivered` with note `withheld_unauthorized_recipient`, and nothing is sent.

**B5. Actual receipt.** Check inbox, spam folder and headers of both emails: SPF/DKIM pass for the sender domain; Reply-To on the acknowledgment = the demo business address. Brevo → Transactional → Logs shows the same message ids as `provider_ref`.

**B6. Duplicate submission.** In Chrome DevTools → Network, right-click the successful `POST /api/leads` → *Replay XHR* (or *Copy as fetch* and run it in the console). The response says `duplicate: true`, no second email arrives, and `generate_lead` does not fire again (phase G).

**B7. Provider failure and recovery** (also proves alerting does not depend on email). ▶ you run
```powershell
'invalid-key-for-test' | npx wrangler secret put BREVO_API_KEY -c wrangler.generated.json
```
Submit one more test lead, then:
```powershell
npm run ops -- failed --target preview          # internal/ack rows FAILED with auth_failed (non-retryable)
```
The alert webhook receives "Delivery … FAILED". Within the hour, the hourly "Delivery attention needed" message arrives too. Now restore:
```powershell
Get-Clipboard | npx wrangler secret put BREVO_API_KEY -c wrangler.generated.json; Set-Clipboard -Value ' '
npm run ops -- replay --all-failed --target preview
# ≤ 10 minutes later:
npm run ops -- status --target preview          # delivered; the email arrives
```

**B8. Reconciliation.** ▶ you run
```powershell
$env:BREVO_API_KEY = Get-Clipboard; Set-Clipboard -Value ' '
npm run ops -- reconcile --target preview
Remove-Item Env:BREVO_API_KEY
```
Recently accepted emails get `provider_status` delivered/deferred/bounced etc. Optional, with your authorisation: include a deliberately non-existent mailbox **on your own domain** in `TEST_RECIPIENTS`, submit with it, and confirm that reconcile marks it bounced. Then fix it with `replay <leadId> --resend --destination email:ack`.

**B9. Retry with the same key.** Covered by automated tests: Brevo's 30-minute window and the timeout case. A live 5xx cannot be forced safely. Record "not forced live".

---

## Phase G — GA4 and GTM (isolated test property and container)

**G1. Create the test property and container.**
- GA4: Admin → Create property `ALL8 framework test (do not use)`, plus a Web data stream for `https://all8-framework-demo-dev-preview.<subdomain>.workers.dev`. Turn **off** Google Signals and ads personalisation. Note the Measurement ID `G-…`.
- GTM: create a container `all8-framework-demo-dev` (Web) and build it from `sites/demo/TRACKING.md`:
  - Admin → Container settings → **Enable consent overview**.
  - Google tag (GA4 Measurement ID), firing on *Initialization – All pages*, with consent requirement *built-in checks*. GA4 needs `analytics_storage`.
  - One Custom Event trigger and GA4 Event tag per event in TRACKING.md, forwarding its parameters. Mark only `generate_lead` (and `request_quote`) as key events in GA4.
  - Data Layer Variables for `page_path`, `cta_id`, `cta_location`, `form_name`, `service_name`, `campaign_id`, `landing_page`, `variant`.
  - Submit/Publish the container. It is a test container, so publishing affects only this preview.

**G2. Deploy with the test container.** ▶ you run
```powershell
node scripts/live-dev-config.mjs … --gtm GTM-XXXXXXX     # same flags as before plus --gtm
npm run preflight -- preview                              # refuses ALL8's production container id
npm run build; npx wrangler deploy -c wrangler.generated.json --message "validation G2"
```

**G3. Test matrix.** Use a fresh Chrome profile (or Incognito). DevTools → Network, filter `googletagmanager|google-analytics|collect`. Use GTM **Preview** (Tag Assistant) and GA4 **DebugView**.

| # | Scenario | Expected |
|---|---|---|
| 1 | First visit, no choice made | **zero** requests to googletagmanager.com / google-analytics.com |
| 2 | Reject all; browse 3 pages; submit a form | still zero; the form succeeds |
| 3 | Clear site data; Accept all | gtm.js from **GTM-XXXXXXX only**; `page_view` in DebugView |
| 4 | Service page | `view_service` with `service_name` |
| 5 | `/lp/…?utm_source=test&utm_medium=cpc&utm_campaign=demo_test&gclid=TEST123` | `view_landing_page` with `landing_page`, `variant`, `campaign_id` |
| 6 | Tap the phone link / email link | `click_phone` / `click_email` (intent only) |
| 7 | Focus the first form field | `form_start` once |
| 8 | Submit a valid lead | `generate_lead` **once**, after the server confirms (and `request_quote` on the quote form) |
| 9 | Replay the lead request (B6) | no second `generate_lead` |
| 10 | Privacy choices → analytics only | GA4 fires; `ad_storage` denied in Tag Assistant's consent tab; `ops show` attribution has **no** gclid |
| 11 | Privacy choices → Reject all (withdrawal) | no further hits; `_ga*` cookies gone (Application → Cookies) |
| 12 | GPC on (Firefox: Settings → Privacy → *Tell websites not to sell or share my data*), Accept all | advertising and attribution stay denied; analytics granted |
| 13 | PII check across all of the above | search all captured request payloads (Network search, Ctrl+F) for the test name, email and phone you typed: **no matches** |

**G4. Reporting.** GA4 → Realtime shows the events within minutes. Standard reports take 24–48 h: re-check the next day and record the result.

---

## Phase P — Deployed performance (median of 5 runs)

**P1.** Close other heavy applications. Use a wired or stable connection. If A7 Access is on, turn it off for this phase. Lighthouse simulates a mid-range phone on a slow network, so laptop speed matters less, but CPU contention still adds noise.

**P2. Without optional third-party scripts** (fresh profile, no consent → no tags). ▶ you run
```powershell
$base = 'https://all8-framework-demo-dev-preview.<subdomain>.workers.dev'
$pages = @{ home='/'; service='/services/boiler-replacement'; landing='/lp/boiler-replacement-property-managers'; quote='/request-a-quote' }
New-Item -ItemType Directory -Force $HOME\lh-runs | Out-Null
foreach ($k in $pages.Keys) { 1..5 | ForEach-Object {
  npx --yes lighthouse@12 "$base$($pages[$k])" --quiet --only-categories=performance --form-factor=mobile --screenEmulation.mobile --throttling-method=simulate `
    --chrome-flags="--headless=new" --output=json --output-path="$HOME\lh-runs\notags-$k`__run$_.json" } }
node scripts/lh-summary.mjs $HOME\lh-runs
```

**P3. With authorised Google tracking** (consent granted, so the test container loads):
```powershell
$prof = "$HOME\lh-profile"
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="$prof" "$base/"
# In that window click "Accept all", then close Chrome completely.
foreach ($k in $pages.Keys) { 1..5 | ForEach-Object {
  npx --yes lighthouse@12 "$base$($pages[$k])" --quiet --only-categories=performance --form-factor=mobile --screenEmulation.mobile --throttling-method=simulate `
    --disable-storage-reset --chrome-flags="--headless=new --user-data-dir=$prof" --output=json --output-path="$HOME\lh-runs\tags-$k`__run$_.json" } }
node scripts/lh-summary.mjs $HOME\lh-runs
```
Check one "tags" report: googletagmanager.com is in the network requests. If it is missing, consent did not persist; repeat the Accept step.

**P4. JavaScript weight** comes from the build: run `node scripts/js-weight.mjs out` after `npm run build`. C1 confirms the deployed responses are compressed.

The budget is ≥ 95 score without third-party scripts, LCP ≤ 2.5 s, CLS ≤ 0.1. "With tags" is reported, not gated. **Field data** (CrUX / Search Console Core Web Vitals) needs real traffic and comes later.

---

## Clean up (after results are recorded)

▶ you run
```powershell
npx wrangler delete all8-framework-demo-dev-preview          # Worker (asks to confirm)
npx wrangler d1 delete all8-framework-demo-dev-preview-leads
npx wrangler r2 bucket delete all8-framework-demo-dev-uploads   # if created; empty it first in the dashboard
```
Then:
- delete the Turnstile widget, the Brevo test key, and the GA4 property and GTM container (or keep them clearly labelled for the next release test);
- delete `$HOME\lh-runs` and `$HOME\lh-profile`;
- on your machine: `git switch main; git branch -D validation/live-dev`.

---

## Results (fill in; send to Claude without secrets or lead contents)

| Step | Result | Notes / output lines |
|---|---|---|
| A1 local checks | | |
| A6 preflight --remote | | |
| C1 live:check | | `N passed, M failed` |
| C2 lead stored + simulated delivery | | |
| C3 cron outbox_run seen | | |
| C4 persistence across deploy | | |
| C5 configuration alert received (during B2) | | |
| C6 secrets names only, health clean | | |
| C7 rollback + forward | | version ids |
| C8 R2/Images (if approved): EXIF/GPS removed, disguised file rejected, PDF quarantined | | |
| B3 idempotency placement (header / body / both) | | 3 lines + emails received |
| B4 internal + ack delivered, unauthorised ack withheld | | |
| B5 receipt, SPF/DKIM, Reply-To | | |
| B6 duplicate submission: one email | | |
| B7 failure → alert → replay → delivered | | |
| B8 reconcile statuses | | |
| G3 matrix rows 1–13 | | row numbers that failed |
| G4 GA4 realtime / next-day reports | | |
| P2 medians without tags | | paste table |
| P3 medians with tags | | paste table |
| Cleanup done | | date |
