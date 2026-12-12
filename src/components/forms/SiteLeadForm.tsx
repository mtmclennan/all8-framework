import { resolveForm } from "@/lib/forms/core";
import type { FormType } from "@/lib/forms/core";
import { primaryEmail, primaryPhone, site } from "@/lib/site";

import { LeadForm } from "./LeadForm";

/** Server wrapper: resolves the configured form definition and feeds site settings into the client form. */
export function SiteLeadForm({ formType, submitLabel, defaultService, campaign }: { formType: FormType; submitLabel?: string; defaultService?: string; campaign?: { campaignId?: string; landingPage?: string; variant?: string; experimentId?: string } }) {
  const cfg = site();
  const phone = primaryPhone();
  const email = primaryEmail();
  const resolved = resolveForm(formType, cfg.forms.definitions);
  // With uploads disabled for the site, the field is hidden whatever the form says (no upload code ships).
  const form = cfg.uploads.mode === "disabled" ? { ...resolved, fields: { ...resolved.fields, uploads: "hidden" as const } } : resolved;
  return (
    <LeadForm
      form={submitLabel ? { ...form, submitLabel } : form}
      endpoint={cfg.forms.endpoint}
      services={cfg.forms.services}
      defaultService={defaultService && cfg.forms.services.some((s) => s.value === defaultService) ? defaultService : undefined}
      campaign={campaign}
      privacyNote={cfg.forms.privacyNote}
      privacyHref="/privacy"
      uploadMode={cfg.uploads.mode}
      maxUploadMb={cfg.uploads.maxMb}
      fallbackContact={{ phoneDisplay: phone?.display, phoneHref: phone ? `tel:${phone.e164}` : undefined, email: email?.address }}
    />
  );
}
