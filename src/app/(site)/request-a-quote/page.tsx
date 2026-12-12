import type { Metadata } from "next";

import { SiteLeadForm } from "@/components/forms/SiteLeadForm";
import { buildMetadata } from "@/lib/seo/metadata";
import { pages, primaryPhone } from "@/lib/site";

export function generateMetadata(): Metadata {
  return buildMetadata({ ...pages().quote.seo, path: "/request-a-quote" });
}

export default function QuotePage() {
  const q = pages().quote;
  const phone = primaryPhone();
  return (
    <div className="container-site section-y">
      <h1 className="text-3xl font-bold md:text-4xl">{q.h1}</h1>
      <p className="mt-3 max-w-2xl text-lg text-[var(--color-ink-muted)]">{q.intro}</p>
      <div className="mt-10 grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <SiteLeadForm formType="quote" submitLabel="Send quote request" />
        <aside className="grid content-start gap-6">
          {q.nextSteps.length > 0 && (
            <section aria-labelledby="next-steps" className="card">
              <h2 id="next-steps" className="text-lg font-bold">What happens next</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5">{q.nextSteps.map((s) => <li key={s}>{s}</li>)}</ol>
            </section>
          )}
          {phone && <p>Prefer to talk? Call <a className="font-semibold underline" href={`tel:${phone.e164}`} data-track="click_phone" data-cta-id="quote_aside_phone" data-cta-location="quote_page">{phone.display}</a>.</p>}
        </aside>
      </div>
    </div>
  );
}
