import type { Metadata } from "next";

import { buildMetadata, clip } from "@/lib/seo/metadata";
import { collection, moduleActive, site } from "@/lib/site";
import { requireModule } from "@/lib/site/indexPage";
import { IndexPage } from "@/templates/IndexPage";

const H1 = "Resources";
const intro = () => `Practical guides from ${site().publicName}.`;
const description = () => clip(`Guides and articles from ${site().publicName} to help you plan your project.`);

export function generateMetadata(): Metadata {
  if (!moduleActive("articles", "articles")) return {};
  return buildMetadata({ title: `Resources and Articles`, description: description(), path: "/resources" });
}

export default function Page() {
  requireModule("articles", "articles");
  const items = collection("articles").sort((a, b) => b.publishedOn.localeCompare(a.publishedOn)).map((a) => ({ title: a.title, body: a.excerpt, href: `/resources/${a.slug}` }));
  return <IndexPage path="/resources" h1={H1} intro={intro()} description={description()} items={items} />;
}
