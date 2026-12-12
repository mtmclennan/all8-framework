"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";

import { track, trackConversionOnce } from "@/lib/analytics/client";
import { currentAttribution } from "@/lib/attribution/capture";
import { clientValidate, HONEYPOT_FIELD, type ResolvedForm } from "@/lib/forms/core";

import type { Upload } from "./UploadField";
import { useTurnstile } from "./useTurnstile";

// Upload UI is code-split: pages whose form has uploads disabled never download it.
const UploadField = dynamic(() => import("./UploadField").then((m) => m.UploadField), { ssr: false });

type Option = { value: string; label: string };

export type LeadFormProps = {
  form: ResolvedForm;
  endpoint: string;
  services: Option[];
  defaultService?: string;
  campaign?: { campaignId?: string; landingPage?: string; variant?: string; experimentId?: string };
  privacyNote: string;
  privacyHref: string;
  fallbackContact: { phoneDisplay?: string; phoneHref?: string; email?: string };
  thankYouPath?: string;
  maxUploadMb?: number;
  uploadMode?: "disabled" | "images" | "documents";
};


/**
 * Lead form driven by a resolved form definition (site.json → forms.definitions).
 * Validates with the same schema and field rules the Worker enforces, then
 * POSTs JSON. A conversion is recorded only after the server confirms the
 * inquiry was stored, and only once per submission.
 */
export function LeadForm(p: LeadFormProps) {
  const uid = useId();
  const summaryRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "submitting" | "failed">("idle");
  const [failMessage, setFailMessage] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const submissionId = useRef<string | null>(null);
  const started = useRef(false);
  const { ref: turnstileRef, ...turnstile } = useTurnstile();
  const f = p.form.fields;
  const show = (k: keyof typeof f) => f[k] !== "hidden";
  const req = (k: keyof typeof f) => f[k] === "required";
  const id = (n: string) => `${uid}-${n}`;
  const sid = () => (submissionId.current ??= crypto.randomUUID());

  function onFirstInteraction() {
    if (started.current) return;
    started.current = true;
    turnstile.load();
    track("form_start", { form_name: p.form.formType, campaign_id: p.campaign?.campaignId, variant: p.campaign?.variant });
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (uploads.some((u) => u.status === "uploading")) return;
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) ?? "");
    const details = Object.fromEntries(p.form.custom.map((c) => [c.key, text(`details.${c.key}`).trim()]).filter(([, v]) => v));
    const payload = {
      submissionId: sid(),
      formType: p.form.formType,
      name: text("name"),
      email: text("email"),
      phone: text("phone"),
      company: text("company"),
      service: text("service") || undefined,
      siteLocation: text("siteLocation"),
      timing: text("timing"),
      message: text("message"),
      preferredContact: (fd.get("preferredContact") as "email" | "phone" | "either" | null) ?? "either",
      consent: { contact: fd.get("consent") === "on" ? (true as const) : (false as unknown as true), marketing: false },
      attribution: currentAttribution(p.campaign),
      details,
      uploads: uploads.filter((u) => u.status === "done" && u.id).map((u) => u.id!),
      turnstileToken: turnstile.token() ?? undefined,
      [HONEYPOT_FIELD]: text(HONEYPOT_FIELD),
    };
    const fe = clientValidate({ ...payload, consent: fd.get("consent") === "on" }, p.form);
    if (Object.keys(fe).length) {
      setErrors(fe);
      track("form_error", { form_name: p.form.formType, error_fields: Object.keys(fe).join(",") });
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setErrors({});
    setState("submitting");
    try {
      const res = await fetch(p.endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; captured?: boolean; fieldErrors?: Record<string, string>; message?: string };
      if (res.ok && body.ok) {
        if (body.captured) {
          const params = { form_name: p.form.formType, service_name: payload.service ?? "", campaign_id: p.campaign?.campaignId ?? "", landing_page: p.campaign?.landingPage ?? "", variant: p.campaign?.variant ?? "" };
          trackConversionOnce("generate_lead", payload.submissionId, params);
          if (p.form.formType === "quote") trackConversionOnce("request_quote", payload.submissionId, params);
        }
        try {
          sessionStorage.setItem("all8:thanks", JSON.stringify({ formType: p.form.formType }));
        } catch {
          /* ignore */
        }
        setTimeout(() => window.location.assign(p.thankYouPath ?? "/thank-you"), 300);
        return;
      }
      if (res.status === 400 && body.fieldErrors) {
        setErrors(body.fieldErrors);
        setState("idle");
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
      if (res.status === 409) submissionId.current = null;
      turnstile.reset();
      setFailMessage(res.status === 429 ? "Too many attempts. Please wait a minute and try again." : body.message ?? "We couldn't send your request.");
      setState("failed");
    } catch {
      setFailMessage("We couldn't reach the server.");
      setState("failed");
    }
  }

  const err = (n: string) => errors[n] ?? (n === "consent" ? errors["consent.contact"] : undefined);
  const field = (n: string, help?: boolean) => ({
    id: id(n),
    name: n,
    "aria-invalid": err(n) ? (true as const) : undefined,
    "aria-describedby": [err(n) ? id(`${n}-err`) : null, help ? id(`${n}-help`) : null].filter(Boolean).join(" ") || undefined,
  });
  const errText = (n: string) => (err(n) ? <p id={id(`${n}-err`)} className="error-text">{err(n)}</p> : null);
  const optional = (required: boolean) => (required ? null : <span className="help font-normal"> (optional)</span>);
  const errorList = Object.entries(errors);
  const anchor = (k: string) => `#${id(k === "consent.contact" ? "consent" : k)}`;
  const contactHelp = req("phone") ? "A phone number is required." : "An email address or a phone number is required.";

  return (
    <form noValidate onSubmit={onSubmit} onFocus={onFirstInteraction} className="grid gap-5" aria-describedby={id("privacy")}>
      {errorList.length > 0 && (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded border-2 border-[#B3261E] bg-red-50 p-4">
          <p className="font-bold">Please fix {errorList.length === 1 ? "this" : `these ${errorList.length}`}:</p>
          <ul className="mt-2 list-disc pl-5">
            {errorList.map(([k, v]) => (
              <li key={k}><a className="underline" href={anchor(k)}>{v}</a></li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={id("name")}>Name</label>
          <input className="field" autoComplete="name" required {...field("name")} />
          {errText("name")}
        </div>
        {show("company") && (
          <div>
            <label className="label" htmlFor={id("company")}>Company{optional(req("company"))}</label>
            <input className="field" autoComplete="organization" required={req("company")} {...field("company")} />
            {errText("company")}
          </div>
        )}
        <div>
          <label className="label" htmlFor={id("email")}>Email{req("phone") ? optional(false) : null}</label>
          <input className="field" type="email" autoComplete="email" inputMode="email" {...field("email", true)} />
          {errText("email")}
        </div>
        {show("phone") && (
          <div>
            <label className="label" htmlFor={id("phone")}>Phone</label>
            <input className="field" type="tel" autoComplete="tel" inputMode="tel" required={req("phone")} {...field("phone", true)} />
            {errText("phone")}
          </div>
        )}
      </div>
      <p id={id("email-help")} className="help -mt-3">{contactHelp}</p>
      <span id={id("phone-help")} hidden>{contactHelp}</span>

      {show("service") && p.services.length > 0 && (
        <div>
          <label className="label" htmlFor={id("service")}>Service{optional(req("service"))}</label>
          <select className="field" defaultValue={p.defaultService ?? ""} required={req("service")} {...field("service")}>
            <option value="">Choose a service</option>
            {p.services.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          {errText("service")}
        </div>
      )}

      {(show("siteLocation") || show("timing")) && (
        <div className="grid gap-5 sm:grid-cols-2">
          {show("siteLocation") && (
            <div>
              <label className="label" htmlFor={id("siteLocation")}>Site location{optional(req("siteLocation"))}</label>
              <input className="field" autoComplete="address-level2" placeholder="City or address" required={req("siteLocation")} {...field("siteLocation")} />
              {errText("siteLocation")}
            </div>
          )}
          {show("timing") && (
            <div>
              <label className="label" htmlFor={id("timing")}>Timing{optional(req("timing"))}</label>
              <input className="field" placeholder="e.g. before end of March" required={req("timing")} {...field("timing")} />
              {errText("timing")}
            </div>
          )}
        </div>
      )}

      {p.form.custom.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2">
          {p.form.custom.map((c) => {
            const n = `details.${c.key}`;
            return (
              <div key={c.key}>
                <label className="label" htmlFor={id(n)}>{c.label}{optional(c.required)}</label>
                {c.help && <p id={id(`${n}-help`)} className="help mb-2">{c.help}</p>}
                {c.type === "select" ? (
                  <select className="field" defaultValue="" required={c.required} {...field(n, Boolean(c.help))}>
                    <option value="">Choose…</option>
                    {c.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input className="field" inputMode={c.type === "number" ? "decimal" : undefined} maxLength={c.maxLength} required={c.required} {...field(n, Boolean(c.help))} />
                )}
                {errText(n)}
              </div>
            );
          })}
        </div>
      )}

      <div>
        <label className="label" htmlFor={id("message")}>{p.form.messageLabel}</label>
        {p.form.messageHelp && <p id={id("message-help")} className="help mb-2">{p.form.messageHelp}</p>}
        <textarea className="field min-h-36" rows={5} required {...field("message", Boolean(p.form.messageHelp))} />
        {errText("message")}
      </div>

      {show("uploads") && p.uploadMode !== "disabled" && (
        <UploadField
          inputId={id("uploads")}
          required={req("uploads")}
          maxUploadMb={p.maxUploadMb ?? 10}
          documents={p.uploadMode === "documents"}
          uploads={uploads}
          setUploads={setUploads}
          submissionId={sid}
          error={errText("uploads")}
        />
      )}

      {show("preferredContact") && (
        <fieldset>
          <legend className="label">Preferred contact method</legend>
          <div className="flex flex-wrap gap-4">
            {(["either", "email", "phone"] as const).map((v) => (
              <label key={v} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="preferredContact" value={v} defaultChecked={v === "either"} className="size-5" />
                {v === "either" ? "Either" : v === "email" ? "Email" : "Phone"}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {/* Honeypot: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={id(HONEYPOT_FIELD)}>Leave this empty</label>
        <input id={id(HONEYPOT_FIELD)} name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" />
      </div>

      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" required className="mt-1 size-5 shrink-0" {...field("consent")} />
          <span>You may contact me about this request.</span>
        </label>
        {errText("consent")}
      </div>

      <div ref={turnstileRef} />

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={state === "submitting" || uploads.some((u) => u.status === "uploading")}>
          {state === "submitting" ? "Sending…" : p.form.submitLabel}
        </button>
        <p id={id("privacy")} className="help max-w-md">
          {p.privacyNote} <a className="underline" href={p.privacyHref}>Privacy policy</a>
        </p>
      </div>

      <div aria-live="polite">
        {state === "failed" && (
          <div role="alert" className="rounded border-2 border-[#B3261E] p-4">
            <p className="font-bold">{failMessage} Your details are still in the form — please try again, or contact us directly:</p>
            <p className="mt-2">
              {p.fallbackContact.phoneHref && <a className="underline" href={p.fallbackContact.phoneHref}>{p.fallbackContact.phoneDisplay}</a>}
              {p.fallbackContact.phoneHref && p.fallbackContact.email && " · "}
              {p.fallbackContact.email && <a className="underline" href={`mailto:${p.fallbackContact.email}`}>{p.fallbackContact.email}</a>}
            </p>
          </div>
        )}
      </div>
    </form>
  );
}
