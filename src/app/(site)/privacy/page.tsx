import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Prose } from "@/components/content/Prose";
import { buildMetadata } from "@/lib/seo/metadata";
import { site } from "@/lib/site";
import { legalDoc } from "@/lib/site/legal";

export function generateMetadata(): Metadata {
  return buildMetadata({ title: "Privacy Policy", description: `Privacy Policy for ${site().legalName.value}: how this website handles information and how to contact us.`, path: "/privacy" });
}

export default function Page() {
  const doc = legalDoc("privacy");
  if (!doc) notFound();
  return (
    <div className="container-site section-y max-w-3xl">
      <Prose markdown={doc} />
    </div>
  );
}
