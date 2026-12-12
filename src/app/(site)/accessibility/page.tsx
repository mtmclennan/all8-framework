import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Prose } from "@/components/content/Prose";
import { buildMetadata } from "@/lib/seo/metadata";
import { site } from "@/lib/site";
import { legalDoc } from "@/lib/site/legal";

export function generateMetadata(): Metadata {
  return buildMetadata({ title: "Accessibility", description: `Accessibility for ${site().legalName.value}: how this website handles information and how to contact us.`, path: "/accessibility" });
}

export default function Page() {
  const doc = legalDoc("accessibility");
  if (!doc) notFound();
  return (
    <div className="container-site section-y max-w-3xl">
      <Prose markdown={doc} />
    </div>
  );
}
