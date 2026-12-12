import { describe, expect, it } from "vitest";

import { httpScanner, signVerdict, verifyScannerRequest } from "../../worker/src/scanner";

const SECRET = "scanner-test-secret";
const PDF = new TextEncoder().encode("%PDF-1.7 harmless");

/** A reference scanner service built on the documented contract. */
function scannerService(opts: { verdict?: "clean" | "infected"; tamperReply?: boolean; unsigned?: boolean } = {}) {
  const seen = new Set<string>();
  const log: Array<string | null> = [];
  const captured: Request[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    const body = new Uint8Array(init.body as Uint8Array);
    const headers = new Headers(init.headers);
    captured.push(new Request("https://scanner.test", { method: "POST", headers, body }));
    const problem = await verifyScannerRequest({ headers, body }, SECRET, seen);
    log.push(problem);
    if (problem) return new Response(JSON.stringify({ error: problem }), { status: 401 });
    const verdict = opts.verdict ?? "clean";
    const sig = await signVerdict(SECRET, headers.get("x-all8-request-id")!, body, verdict);
    const replyVerdict = opts.tamperReply ? (verdict === "clean" ? "infected" : "clean") : verdict;
    return new Response(JSON.stringify({ verdict: opts.tamperReply ? "clean" : replyVerdict }), { status: 200, headers: opts.unsigned ? {} : { "x-all8-signature": sig } });
  }) as unknown as typeof fetch;
  return { fetcher, log, captured, seen };
}

describe("scanner request authentication", () => {
  it("signs the file contents, timestamp and a single-use id; a correct scanner accepts it and its signed verdict is trusted", async () => {
    const svc = scannerService({ verdict: "infected" });
    const r = await httpScanner("https://scanner.test", SECRET, svc.fetcher).scan({ key: "quarantine/s/u", bytes: PDF, contentType: "application/pdf" });
    expect(svc.log).toEqual([null]);
    expect(r.verdict).toBe("infected");
    const h = svc.captured[0]!.headers;
    expect(h.get("x-all8-content-sha256")).toMatch(/^[0-9a-f]{64}$/);
    expect(h.get("x-all8-signature")).toMatch(/^v1=[0-9a-f]{64}$/);
  });

  it("the scanner rejects altered contents, wrong secrets, stale timestamps and replays", async () => {
    const svc = scannerService();
    await httpScanner("https://scanner.test", SECRET, svc.fetcher).scan({ key: "quarantine/s/u", bytes: PDF, contentType: "application/pdf" });
    const original = svc.captured[0]!;
    const headers = new Headers(original.headers);
    const body = new Uint8Array(await original.arrayBuffer());
    const seen = new Set<string>();
    expect(await verifyScannerRequest({ headers, body }, SECRET, seen)).toBeNull();
    // Replay of the identical, validly signed request:
    expect(await verifyScannerRequest({ headers, body }, SECRET, seen)).toBe("replayed_request");
    // Same headers, different file (digest header no longer matches):
    expect(await verifyScannerRequest({ headers, body: new TextEncoder().encode("%PDF-1.7 evil") }, SECRET, new Set())).toBe("digest_mismatch");
    // Attacker recomputes the digest header but cannot re-sign:
    const forged = new Headers(headers);
    const evil = new TextEncoder().encode("%PDF evil");
    forged.set("x-all8-content-sha256", [...new Uint8Array(await crypto.subtle.digest("SHA-256", evil))].map((x) => x.toString(16).padStart(2, "0")).join(""));
    expect(await verifyScannerRequest({ headers: forged, body: evil }, SECRET, new Set())).toBe("bad_signature");
    expect(await verifyScannerRequest({ headers, body }, "other-secret", new Set())).toBe("bad_signature");
    expect(await verifyScannerRequest({ headers, body }, SECRET, new Set(), () => Date.now() + 10 * 60_000)).toBe("stale_or_future_timestamp");
    const v0 = new Headers(headers);
    v0.set("x-all8-signature", "v0=abc");
    expect(await verifyScannerRequest({ headers: v0, body }, SECRET, new Set())).toBe("bad_signature_version");
  });

  it("fails closed: unsigned or tampered verdicts, errors and timeouts all keep the file quarantined", async () => {
    const scan = (fetcher: typeof fetch) => httpScanner("https://scanner.test", SECRET, fetcher).scan({ key: "k", bytes: PDF, contentType: "application/pdf" });
    expect((await scan(scannerService({ unsigned: true }).fetcher)).verdict).toBe("error");
    expect((await scan(scannerService({ verdict: "infected", tamperReply: true }).fetcher)).verdict).toBe("error");
    expect((await scan((async () => new Response("{}", { status: 500 })) as unknown as typeof fetch)).verdict).toBe("error");
    expect((await scan((async () => new Response('{"verdict":"maybe"}')) as unknown as typeof fetch)).verdict).toBe("error");
    expect((await scan((async () => { throw new DOMException("timed out", "TimeoutError"); }) as unknown as typeof fetch))).toMatchObject({ verdict: "error", detail: "TimeoutError" });
  });
});
