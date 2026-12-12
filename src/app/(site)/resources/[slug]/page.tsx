import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buildMetadata } from "@/lib/seo/metadata";
import { find } from "@/lib/site";
import { SENTINEL, staticParams } from "@/lib/site/routes";
import { ArticlePage } from "@/templates/DetailPages";

export const dynamicParams = false;
export const generateStaticParams = () => staticParams("articles", "articles");

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("articles", slug);
  if (!item) return {};
  return buildMetadata({ ...item.seo, path: `/resources/${item.slug}`, type: "article", publishedTime: item.publishedOn, modifiedTime: item.updatedOn });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("articles", slug);
  if (!item) notFound();
  return <ArticlePage item={item} />;
}
