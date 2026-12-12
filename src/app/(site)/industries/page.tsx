import type { Metadata } from "next";

import { buildMetadata, clip } from "@/lib/seo/metadata";
import { collection, moduleActive, site } from "@/lib/site";
import { requireModule } from "@/lib/site/indexPage";
import { IndexPage } from "@/templates/IndexPage";

const H1 = "Industries we serve";
const intro = () => `How ${site().publicName} works with different kinds of customers.`;
const description = () => clip(`Industries ${site().publicName} works with: ${collection("industries").map((i) => i.name).join(", ")}.`);

export function generateMetadata(): Metadata {
  if (!moduleActive("industries", "industries")) return {};
  return buildMetadata({ title: `Industries We Serve`, description: description(), path: "/industries" });
}

export default function Page() {
  requireModule("industries", "industries");
  const items = collection("industries").sort((a, b) => a.order - b.order).map((i) => ({ title: i.name, body: i.intro, href: `/industries/${i.slug}` }));
  return <IndexPage path="/industries" h1={H1} intro={intro()} description={description()} items={items} />;
}
