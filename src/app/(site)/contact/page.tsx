import type { Metadata } from "next";
import { Mail, MapPin, Phone } from "@/components/icons";

import { SiteLeadForm } from "@/components/forms/SiteLeadForm";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildMetadata } from "@/lib/seo/metadata";
import { graph, ids, webPage } from "@/lib/schema/graph";
import { pages, primaryEmail, primaryPhone, site } from "@/lib/site";

export function generateMetadata(): Metadata {
  return buildMetadata({ ...pages().contact.seo, path: "/contact" });
}

export default function ContactPage() {
  const cfg = site();
  const c = pages().contact;
  const phone = primaryPhone();
  const email = primaryEmail();
  const addresses = cfg.contact.addresses.value.filter((a) => a.public);
  return (
    <div className="container-site section-y">
      <h1 className="text-3xl font-bold md:text-4xl">{c.h1}</h1>
      <p className="mt-3 max-w-2xl text-lg text-[var(--color-ink-muted)]">{c.intro}</p>
      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_1.6fr]">
        <address className="grid content-start gap-6 not-italic">
          {phone && (
            <p className="flex gap-3"><Phone aria-hidden="true" className="mt-1 size-5 text-[var(--color-brand)]" /><span><span className="block font-bold">Phone</span><a className="text-lg underline" href={`tel:${phone.e164}`} data-track="click_phone" data-cta-id="contact_phone" data-cta-location="contact">{phone.display}</a></span></p>
          )}
          {email && (
            <p className="flex gap-3"><Mail aria-hidden="true" className="mt-1 size-5 text-[var(--color-brand)]" /><span><span className="block font-bold">Email</span><a className="text-lg underline" href={`mailto:${email.address}`} data-track="click_email" data-cta-id="contact_email" data-cta-location="contact">{email.address}</a></span></p>
          )}
          {addresses.map((a) => (
            <p key={a.label} className="flex gap-3"><MapPin aria-hidden="true" className="mt-1 size-5 text-[var(--color-brand)]" /><span><span className="block font-bold">{a.label}</span>{a.streetAddress}<br />{a.addressLocality}, {a.addressRegion} {a.postalCode}</span></p>
          ))}
          {cfg.contact.hours && (
            <div><p className="font-bold">Hours</p><ul>{cfg.contact.hours.value.map((h) => <li key={h.dayOfWeek.join()}>{h.dayOfWeek.length > 1 ? `${h.dayOfWeek[0]}–${h.dayOfWeek.at(-1)}` : h.dayOfWeek[0]}: {h.opens}–{h.closes}</li>)}</ul></div>
          )}
        </address>
        <section aria-labelledby="contact-form"><h2 id="contact-form" className="text-xl font-bold">Send a message</h2><div className="mt-4"><SiteLeadForm formType="contact" /></div></section>
      </div>
      <JsonLd data={graph([webPage(cfg, { path: "/contact", name: c.seo.title, description: c.seo.description, type: "ContactPage", about: ids(cfg.canonicalOrigin).org })])} />
    </div>
  );
}
