# File uploads

Uploads are **off by default** (`site.json → uploads.mode: "disabled"`). Turn them on per site only when the business needs photos or documents with an inquiry. Then enable the `uploads` field on the forms that need it (`forms.definitions.<form>.fields.uploads`). The validator refuses a form that shows uploads while the mode is disabled.

## Modes

| | `disabled` | `images` | `documents` |
|---|---|---|---|
| Accepted | nothing (`/api/uploads` → 404) | JPEG, PNG, WebP | images as left, plus PDF |
| Type check | — | file signature (magic bytes); the name and browser type are ignored | same; PDF by signature |
| Limits | — | size (`maxMb`), count (`maxFiles`), pixels (`maxMegapixels`) and dimensions, checked from the header **before** decoding | same |
| Processing | — | decoded and re-encoded to WebP by the Cloudflare Images binding; all metadata (EXIF GPS, camera, XMP, comments) removed | images as left; PDFs stored unchanged in `quarantine/` |
| Availability | — | immediately, via signed link | images immediately; a PDF only after a scanner reports it clean |
| Production requirement | — | `IMAGES` binding (refused otherwise) | `IMAGES` binding **and** a scanner (refused otherwise) |

Common to all modes:
- Private R2 bucket. Nothing is public, and no object key contains the visitor's file name.
- Object keys are random UUIDs bound to the submission id. A lead can only reference uploads made for its own submission; the Worker re-checks this.
- The business opens files through HMAC-signed links that expire after 14 days. Responses use `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
- Orphaned uploads (no lead within 24 h) and the uploads of leads past retention are deleted by the cron.
- In development, without the Images binding, images are stripped structurally (EXIF/XMP/text chunks removed) rather than re-encoded. Production never takes that path.

## Documents need a scanner

The framework does **not** include an antivirus engine. In `documents` mode, PDFs wait in `quarantine/` and are never served or linked until a scanner returns `clean`. An `infected` result deletes the file. Scanner errors are retried by the cron. Notifications hold for up to 15 minutes while scans finish, then go out listing any still-pending file as "awaiting a security scan".

The Worker calls any HTTPS service you control through a small, signed contract (`worker/src/scanner.ts`).

### Scanner contract (v1)

**Request** from the Worker:

```
POST <SCANNER_URL>
Content-Type: application/pdf
X-ALL8-Key: quarantine/<submissionId>/<uploadId>
X-ALL8-Request-Id: <random UUID, single use>
X-ALL8-Timestamp: <unix seconds>
X-ALL8-Content-SHA256: <hex SHA-256 of the body>
X-ALL8-Signature: v1=<hex HMAC-SHA256(SCANNER_SECRET, canonical request)>
<file bytes>

canonical request = "v1\nPOST\n" + requestId + "\n" + timestamp + "\n" + key + "\n" + contentType + "\n" + sha256(body)
```

**The scanner must, in this order:**
1. Reject a signature version other than `v1`.
2. Reject a timestamp more than 300 s from its own clock.
3. Compute SHA-256 of the received body and compare it with `X-ALL8-Content-SHA256`.
4. Recompute the HMAC over the canonical request and compare in constant time.
5. Reject a request id it has already seen. It must remember ids for at least 10 minutes.

Any failure → `401`, and no scan. `verifyScannerRequest()` in `worker/src/scanner.ts` is a reference implementation, and `tests/worker/scanner.test.ts` shows each rejection case.

**Response** (signed, so a proxy or a spoofed endpoint cannot turn "infected" into "clean"):

```
200 { "verdict": "clean" | "infected", "detail": "optional" }
X-ALL8-Signature: v1=<hex HMAC-SHA256(SCANNER_SECRET, "v1\nVERDICT\n" + requestId + "\n" + sha256(body) + "\n" + verdict)>
```

`signVerdict()` produces the header. The Worker accepts a verdict only if the signature matches that exact request id, file digest and verdict.

**Fail closed.** These all count as `error`, and the file stays in quarantine to be retried by the cron:
- network errors or a timeout (30 s);
- a non-2xx response;
- an unknown verdict;
- a missing or wrong response signature.

Only a correctly signed `clean` releases a file. A correctly signed `infected` deletes it. Rotating `SCANNER_SECRET` needs both sides updated together; until then, scans fail closed and files wait in quarantine.

### Options (decide with the business; get current prices before committing)

1. **Self-hosted ClamAV behind a small REST wrapper**: a container on infrastructure ALL8 or the business controls. Files never leave that infrastructure. You pay for hosting, and someone must keep signatures and the container updated. ClamAV's detection is basic; it is a filter, not a guarantee.
2. **A commercial scanning API.** Choose one with a data-processing agreement, no file retention, and a region acceptable to the business. **Sending customer files to any third party requires the business's documented approval** and a line in the privacy policy.
3. **Do not use public multi-engine services** that share submitted files with others (for example VirusTotal's public API). They are unsuitable for customer documents.
4. **No scanner:** stay in `images` mode, or ask customers to email documents. Images are re-encoded, which removes embedded payloads, so photos do not need a scanner.

`npm run preflight -- production` warns when documents mode is configured and lists `SCANNER_URL` and `SCANNER_SECRET` as required secrets. The Worker reports `scanner_missing` and refuses documents until both are set.

## Costs and accounts

- R2 needs a payment method on the Cloudflare account even within its free allowance. Images transformations have their own free allowance and billing. Confirm current terms before enabling for a customer.
- Turn uploads on only when the business accepts the storage, retention and privacy responsibilities.
