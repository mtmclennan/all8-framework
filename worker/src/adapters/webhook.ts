import type { NormalizedLead } from "../../../src/lib/forms/schema";
import { hmacHex } from "../crypto";
import type { DeliveryResult, LeadAdapter } from "../types";

/**
 * Generic signed webhook (Zapier, Make, n8n, GoHighLevel inbound webhook,
 * ALL8 lead system…). Receivers verify X-All8-Signature = HMAC-SHA256(body)
 * and de-duplicate on X-All8-Idempotency-Key (stable across retries).
 */
export function webhookAdapter(url: string, secret: string, opts: { fileLinks?: (lead: NormalizedLead) => Promise<string[]> } = {}, fetcher: typeof fetch = fetch): LeadAdapter {
  return {
    name: "webhook",
    async deliver(lead, { idempotencyKey }): Promise<DeliveryResult> {
      const files = opts.fileLinks ? await opts.fileLinks(lead) : [];
      const body = JSON.stringify({ type: "lead.created", version: 2, lead, files });
      try {
        const res = await fetcher(url, {
          method: "POST",
          headers: { "content-type": "application/json", "x-all8-signature": await hmacHex(secret, body), "x-all8-idempotency-key": idempotencyKey },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return { ok: true };
        return { ok: false, retryable: res.status >= 500 || res.status === 429, error: `HTTP ${res.status}` };
      } catch (e) {
        return { ok: false, retryable: true, error: e instanceof Error ? e.name : "network_error" };
      }
    },
  };
}
