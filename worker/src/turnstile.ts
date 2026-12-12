import { isTurnstileTestKey } from "../../src/lib/deploy/runtime";

/**
 * Server-side Turnstile verification (siteverify).
 * - Production never accepts Cloudflare's published test secrets: they make
 *   every token pass (or fail), so a misconfigured production would have no
 *   bot protection. The Worker treats them as "not configured" and fails closed.
 * - In production the token must also have been issued for one of this site's
 *   hostnames, so a token solved on another site cannot be replayed here.
 *   (Test keys report hostname "example.com", so this is production-only.)
 * - Network errors throw; the pipeline answers 503 and stores nothing.
 */
export function turnstileVerifier(opts: { secret?: string; production: boolean; allowedHosts: string[]; fetcher?: typeof fetch }) {
  const { secret, production, allowedHosts } = opts;
  if (!secret || (production && isTurnstileTestKey(secret))) return undefined;
  const fetcher = opts.fetcher ?? fetch;
  const hosts = new Set(allowedHosts.map((h) => h.split(":")[0]!.toLowerCase()));
  return async (token: string | undefined, ip: string): Promise<boolean> => {
    if (!token || token.length > 2048) return false;
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip, idempotency_key: crypto.randomUUID() }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`siteverify HTTP ${res.status}`);
    const out = (await res.json()) as { success?: boolean; hostname?: string; "error-codes"?: string[] };
    if (out.success !== true) return false;
    if (production && (!out.hostname || !hosts.has(out.hostname.toLowerCase()))) {
      console.warn(JSON.stringify({ event: "turnstile_hostname_mismatch", hostname: out.hostname ?? null }));
      return false;
    }
    return true;
  };
}
