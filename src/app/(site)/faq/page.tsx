import type { Metadata } from "next";

import { QaList } from "@/components/content/QaList";
import { CtaBand } from "@/components/sections/CtaBand";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildMetadata } from "@/lib/seo/metadata";
import { faqPage, graph, webPage } from "@/lib/schema/graph";
import { collection, moduleActive, site } from "@/lib/site";
import { requireModule } from "@/lib/site/indexPage";

const description = () => `Answers to common questions about working with ${site().publicName}.`;

export function generateMetadata(): Metadata {
  return moduleActive("faq", "faqs") ? buildMetadata({ title: "Frequently Asked Questions", description: description(), path: "/faq" }) : {};
}

export default function FaqPage() {
  requireModule("faq", "faqs");
  const cfg = site();
  const faqs = collection("faqs").filter((f) => f.showOnFaqPage).sort((a, b) => a.order - b.order);
  return (
    <>
      <div className="container-site section-y max-w-3xl">
        <h1 className="text-3xl font-bold md:text-4xl">Frequently asked questions</h1>
        <div className="mt-8"><QaList items={faqs} /></div>
      </div>
      <CtaBand heading="Still have a question?" location="faq_final" />
      <JsonLd data={graph([webPage(cfg, { path: "/faq", name: "Frequently Asked Questions", description: description() }), faqPage(cfg, faqs, "/faq")])} />
    </>
  );
}
