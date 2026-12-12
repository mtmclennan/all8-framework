import type { NormalizedLead } from "../../../src/lib/forms/schema";
import type { AckTemplate } from "../../../src/lib/deploy/runtime.ts";
import type { DeliveryResult, LeadAdapter } from "../types";

export const escapeHtml = (s = "") => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Send = { apiKey: string; from: string; fromName: string; to: Array<{ email: string; name?: string }>; replyTo?: { email: string; name?: string }; subject: string; html: string; text: string; idempotencyKey: string };

/**
 * Brevo transactional send (POST /v3/smtp/email).
 *
 * Idempotency: Brevo deduplicates requests carrying the same `idempotencyKey`
 * (a UUID) for 30 minutes and answers repeats with a `duplicate_parameter`
 * error instead of sending again. Brevo's page describes it as a header while
 * its examples place it in the JSON `headers` object, so both are sent. The
 * key is the outbox row's stored UUID, identical on every retry of that row.
 * Retries more than 30 minutes after the first attempt are outside Brevo's
 * window, so delivery remains at-least-once (DECISIONS D-026).
 *
 * Result meanings: 201 + messageId = accepted by Brevo (not proof of inbox
 * delivery; reconcile later with `npm run ops -- reconcile`); duplicate =
 * an earlier attempt was already accepted; 401/403 = credentials problem
 * (permanent, alerted); 429/5xx/timeouts = retried.
 */
export async function brevoSend(s: Send, fetcher: typeof fetch = fetch): Promise<DeliveryResult> {
  try {
    const res = await fetcher("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": s.apiKey, "content-type": "application/json", accept: "application/json", idempotencyKey: s.idempotencyKey },
      body: JSON.stringify({
        sender: { email: s.from, name: s.fromName },
        to: s.to,
        ...(s.replyTo ? { replyTo: s.replyTo } : {}),
        subject: s.subject,
        htmlContent: s.html,
        textContent: s.text,
        headers: { idempotencyKey: s.idempotencyKey },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { messageId?: string; messageIds?: string[]; code?: string; message?: string };
    if (res.ok) return { ok: true, providerRef: body.messageId ?? body.messageIds?.[0], note: "accepted" };
    if (body.code === "duplicate_parameter") return { ok: true, note: "deduplicated_by_provider" };
    if (res.status === 401 || res.status === 403) return { ok: false, retryable: false, error: `auth_failed HTTP ${res.status}` };
    return { ok: false, retryable: res.status >= 500 || res.status === 429, error: `HTTP ${res.status}${body.code ? ` ${body.code}` : ""}` };
  } catch (e) {
    const name = e instanceof Error ? e.name : "network_error";
    return { ok: false, retryable: true, error: name === "TimeoutError" ? "timeout" : name };
  }
}

/** Internal new-lead notification to the business. */
export function internalNotifyAdapter(opts: { apiKey: string; to: string; from: string; businessName: string; fileLinks?: (lead: NormalizedLead) => Promise<string[]> }, fetcher: typeof fetch = fetch): LeadAdapter {
  return {
    name: "email:internal",
    async deliver(lead, { idempotencyKey }) {
      const c = lead.contact;
      const r = lead.request;
      const a = lead.attribution;
      const rows: Array<[string, string | undefined]> = [
        ["Name", c.name], ["Company", c.company], ["Email", c.email], ["Phone", c.phone], ["Prefers", c.preferredContact],
        ["Form", lead.formType], ["Service", r.service], ["Site location", r.siteLocation], ["Timing", r.timing],
        ...Object.entries(lead.details).map(([k, v]) => [k, v] as [string, string]),
        ["Source / medium", [a.lastTouch?.source, a.lastTouch?.medium].filter(Boolean).join(" / ") || undefined],
        ["Campaign", a.lastTouch?.campaign ?? a.campaignId], ["Landing page", [a.landingPage, a.variant].filter(Boolean).join(" · ") || undefined], ["Converted on", a.conversionPage],
        ["First touch", [a.firstTouch?.source, a.firstTouch?.medium, a.firstTouch?.campaign].filter(Boolean).join(" / ") || undefined],
      ];
      const files = opts.fileLinks ? await opts.fileLinks(lead) : [];
      const table = rows.filter(([, v]) => v).map(([k, v]) => `<tr><th align="left" style="padding:4px 12px 4px 0">${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join("");
      const html = `<h2>New ${escapeHtml(lead.formType)} request</h2><table>${table}</table><h3>Message</h3><p style="white-space:pre-wrap">${escapeHtml(r.message)}</p>${files.length ? `<h3>Attachments (links expire)</h3><ul>${files.map((f, i) => `<li><a href="${escapeHtml(f)}">Attachment ${i + 1}</a></li>`).join("")}</ul>` : ""}<p style="color:#666">Lead ${escapeHtml(lead.id)} · received ${escapeHtml(lead.receivedAt)}</p>`;
      const text = `${rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nMessage:\n${r.message}\n${files.length ? `\nAttachments:\n${files.join("\n")}\n` : ""}\nLead ${lead.id}`;
      return brevoSend({ apiKey: opts.apiKey, from: opts.from, fromName: `${opts.businessName} website`, to: opts.to.split(",").map((e) => ({ email: e.trim() })), ...(c.email ? { replyTo: { email: c.email, name: c.name } } : {}), subject: `New ${lead.formType} request: ${c.name}${r.service ? ` — ${r.service}` : ""}`, html, text, idempotencyKey }, fetcher);
    },
  };
}

/**
 * Customer acknowledgment. Safety rules:
 *  - fixed, business-approved wording; the only visitor-supplied value used is
 *    their name (escaped, length-capped); never their message, links or files;
 *  - only after Turnstile + rate limiting accepted the submission;
 *  - at most `maxPerRecipientPerDay` per address (salted hash, not the address);
 *  - no tracking pixels or marketing content; Reply-To is the business.
 */
export function ackAdapter(opts: { apiKey: string; from: string; replyTo: string; businessName: string; template: AckTemplate; reserve: (lead: NormalizedLead) => Promise<boolean> }, fetcher: typeof fetch = fetch): LeadAdapter {
  return {
    name: "email:ack",
    async deliver(lead, { idempotencyKey }) {
      if (!lead.contact.email || !lead.consent.contact) return { ok: true, note: "skipped_no_email" };
      if (!(await opts.reserve(lead))) return { ok: true, note: "throttled" };
      const name = lead.contact.name.slice(0, 60).replace(/[\r\n<>]/g, "");
      const paras = opts.template.paragraphs.map((p) => p.replaceAll("{{name}}", name));
      const html = `${paras.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}<p>${escapeHtml(opts.template.signature).replace(/\n/g, "<br>")}</p>`;
      const text = `${paras.join("\n\n")}\n\n${opts.template.signature}`;
      return brevoSend({ apiKey: opts.apiKey, from: opts.from, fromName: opts.businessName, to: [{ email: lead.contact.email }], replyTo: { email: opts.replyTo, name: opts.businessName }, subject: opts.template.subject, html, text, idempotencyKey }, fetcher);
    },
  };
}
