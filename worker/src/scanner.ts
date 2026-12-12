import { hmacHex, safeEqual } from "./crypto";

/**
 * Provider-independent malware scanning for the "documents" upload mode.
 *
 * Files land in quarantine/<submissionId>/<uploadId>. A scanner returns
 * clean → moved to uploads/ (downloadable via signed link), infected →
 * deleted, anything else → stays quarantined and is retried by the cron.
 * Nothing in quarantine is ever served. No antivirus engine is bundled; see
 * docs/uploads.md for options and their privacy implications.
 */
export type ScanVerdict = "clean" | "infected" | "error";
export interface FileScanner {
  readonly name: string;
  scan(file: { key: string; bytes: Uint8Array; contentType: string }): Promise<{ verdict: ScanVerdict; detail?: string }>;
}

/** Signature scheme version; bump if the canonical strings change. */
export const SCANNER_SIG_VERSION = "v1";
/** Requests and responses older/newer than this are rejected (clock skew + transit). */
export const SCANNER_MAX_SKEW_SECONDS = 300;

const sha256Hex = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");

/**
 * Canonical strings (docs/uploads.md, "Scanner contract").
 * Request : v1\nPOST\n<requestId>\n<timestamp>\n<objectKey>\n<contentType>\n<sha256(body)>
 * Response: v1\nVERDICT\n<requestId>\n<sha256(body)>\n<verdict>
 */
export const requestString = (p: { requestId: string; timestamp: string; key: string; contentType: string; digest: string }) =>
  [SCANNER_SIG_VERSION, "POST", p.requestId, p.timestamp, p.key, p.contentType, p.digest].join("\n");
export const responseString = (p: { requestId: string; digest: string; verdict: string }) => [SCANNER_SIG_VERSION, "VERDICT", p.requestId, p.digest, p.verdict].join("\n");

/**
 * Generic HTTP scanner client. Each request is authenticated over the actual
 * file contents (SHA-256 digest), a timestamp and a single-use request id;
 * the scanner must answer with a verdict signed over the same request id and
 * digest. Any failure — network, timeout, bad or missing signature, unknown
 * verdict — is "error": the file stays quarantined (fail closed).
 */
export function httpScanner(url: string, secret: string, fetcher: typeof fetch = fetch, now: () => number = Date.now): FileScanner {
  return {
    name: "http",
    async scan({ key, bytes, contentType }) {
      try {
        const digest = await sha256Hex(bytes);
        const requestId = crypto.randomUUID();
        const timestamp = String(Math.floor(now() / 1000));
        const signature = await hmacHex(secret, requestString({ requestId, timestamp, key, contentType, digest }));
        const res = await fetcher(url, {
          method: "POST",
          headers: {
            "content-type": contentType,
            "x-all8-key": key,
            "x-all8-request-id": requestId,
            "x-all8-timestamp": timestamp,
            "x-all8-content-sha256": digest,
            "x-all8-signature": `${SCANNER_SIG_VERSION}=${signature}`,
          },
          body: bytes,
          signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) return { verdict: "error", detail: `HTTP ${res.status}` };
        const body = (await res.json()) as { verdict?: string; detail?: string };
        if (body.verdict !== "clean" && body.verdict !== "infected") return { verdict: "error", detail: "bad_response" };
        const expected = `${SCANNER_SIG_VERSION}=${await hmacHex(secret, responseString({ requestId, digest, verdict: body.verdict }))}`;
        if (!safeEqual(res.headers.get("x-all8-signature") ?? "", expected)) return { verdict: "error", detail: "unsigned_or_forged_verdict" };
        return { verdict: body.verdict, detail: body.detail };
      } catch (e) {
        return { verdict: "error", detail: e instanceof Error ? e.name : "network_error" };
      }
    },
  };
}

/**
 * Reference verifier for SCANNER implementers (TypeScript/Workers/Node 20+).
 * Checks, in order: signature version, timestamp window, body digest, HMAC,
 * and single use of the request id (`seen` must remember ids for at least
 * 2 × SCANNER_MAX_SKEW_SECONDS). Returns null when valid, else the reason.
 * After scanning, sign the reply with `signVerdict`.
 */
export async function verifyScannerRequest(
  req: { headers: Headers; body: Uint8Array },
  secret: string,
  seen: { has(id: string): boolean | Promise<boolean>; add(id: string): unknown },
  now: () => number = Date.now,
): Promise<string | null> {
  const h = (k: string) => req.headers.get(k) ?? "";
  const [version, sig] = h("x-all8-signature").split("=", 2);
  if (version !== SCANNER_SIG_VERSION || !sig) return "bad_signature_version";
  const ts = Number(h("x-all8-timestamp"));
  if (!Number.isInteger(ts) || Math.abs(now() / 1000 - ts) > SCANNER_MAX_SKEW_SECONDS) return "stale_or_future_timestamp";
  const digest = await sha256Hex(req.body);
  if (!safeEqual(digest, h("x-all8-content-sha256"))) return "digest_mismatch";
  const requestId = h("x-all8-request-id");
  if (!/^[0-9a-f-]{36}$/.test(requestId)) return "bad_request_id";
  const expected = await hmacHex(secret, requestString({ requestId, timestamp: h("x-all8-timestamp"), key: h("x-all8-key"), contentType: h("content-type"), digest }));
  if (!safeEqual(sig, expected)) return "bad_signature";
  if (await seen.has(requestId)) return "replayed_request";
  await seen.add(requestId);
  return null;
}

export async function signVerdict(secret: string, requestId: string, body: Uint8Array, verdict: "clean" | "infected"): Promise<string> {
  return `${SCANNER_SIG_VERSION}=${await hmacHex(secret, responseString({ requestId, digest: await sha256Hex(body), verdict }))}`;
}
