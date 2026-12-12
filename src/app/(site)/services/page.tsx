import type { Metadata } from "next";

import { buildMetadata, clip } from "@/lib/seo/metadata";
import { collection, moduleActive, site } from "@/lib/site";
import { requireModule } from "@/lib/site/indexPage";
import { IndexPage } from "@/templates/IndexPage";

const H1 = "Services";
const intro = () => `What ${site().publicName} does. Each service has its own page with scope, process and how to request a quote.`;
const description = () => clip(`Services from ${site().publicName}: ${collection("services").map((s) => s.name).join(", ")}.`);

export function generateMetadata(): Metadata {
  if (!moduleActive("services", "services")) return {};
  return buildMetadata({ title: `Services`, description: description(), path: "/services" });
}

export default function Page() {
  requireModule("services", "services");
  const items = collection("services").sort((a, b) => a.order - b.order).map((s) => ({ title: s.name, body: s.intro, href: `/services/${s.slug}` }));
  return <IndexPage path="/services" h1={H1} intro={intro()} description={description()} items={items} />;
}
