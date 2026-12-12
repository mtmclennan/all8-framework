import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buildMetadata } from "@/lib/seo/metadata";
import { find } from "@/lib/site";
import { SENTINEL, staticParams } from "@/lib/site/routes";
import { IndustryPage } from "@/templates/DetailPages";

export const dynamicParams = false;
export const generateStaticParams = () => staticParams("industries", "industries");

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("industries", slug);
  if (!item) return {};
  return buildMetadata({ ...item.seo, path: `/industries/${item.slug}` });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("industries", slug);
  if (!item) notFound();
  return <IndustryPage item={item} />;
}
