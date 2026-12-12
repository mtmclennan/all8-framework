import type { Metadata } from "next";

import { buildMetadata, clip } from "@/lib/seo/metadata";
import { collection, moduleActive, site } from "@/lib/site";
import { requireModule } from "@/lib/site/indexPage";
import { IndexPage } from "@/templates/IndexPage";

const H1 = "Projects";
const intro = () => `Examples of work ${site().publicName} has completed.`;
const description = () => clip(`Project examples and case studies from ${site().publicName}: the challenge, the work performed and the outcome.`);

export function generateMetadata(): Metadata {
  if (!moduleActive("projects", "projects")) return {};
  return buildMetadata({ title: `Projects and Case Studies`, description: description(), path: "/projects" });
}

export default function Page() {
  requireModule("projects", "projects");
  const items = collection("projects").sort((a, b) => b.publishedOn.localeCompare(a.publishedOn)).map((p) => ({ title: p.title, body: p.summary, href: `/projects/${p.slug}` }));
  return <IndexPage path="/projects" h1={H1} intro={intro()} description={description()} items={items} />;
}
