import type { Metadata } from "next";

import { buildMetadata, clip } from "@/lib/seo/metadata";
import { collection, moduleActive, site } from "@/lib/site";
import { requireModule } from "@/lib/site/indexPage";
import { IndexPage } from "@/templates/IndexPage";

const H1 = "Service areas";
const intro = () => `${site().serviceArea?.value.summary ?? `Where ${site().publicName} works.`}`;
const description = () => clip(`Where ${site().publicName} works, with local details for each area: ${collection("locations").map((l) => l.name).join(", ")}.`);

export function generateMetadata(): Metadata {
  if (!moduleActive("locations", "locations")) return {};
  return buildMetadata({ title: `Service Areas`, description: description(), path: "/service-areas" });
}

export default function Page() {
  requireModule("locations", "locations");
  const items = collection("locations").map((l) => ({ title: l.name, body: l.intro, href: `/service-areas/${l.slug}` }));
  return <IndexPage path="/service-areas" h1={H1} intro={intro()} description={description()} items={items} />;
}
