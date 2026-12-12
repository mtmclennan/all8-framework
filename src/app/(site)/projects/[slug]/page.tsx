import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buildMetadata } from "@/lib/seo/metadata";
import { find } from "@/lib/site";
import { SENTINEL, staticParams } from "@/lib/site/routes";
import { ProjectPage } from "@/templates/DetailPages";

export const dynamicParams = false;
export const generateStaticParams = () => staticParams("projects", "projects");

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("projects", slug);
  if (!item) return {};
  return buildMetadata({ ...item.seo, path: `/projects/${item.slug}` });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("projects", slug);
  if (!item) notFound();
  return <ProjectPage item={item} />;
}
