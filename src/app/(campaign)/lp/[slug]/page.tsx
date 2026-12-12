import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buildMetadata } from "@/lib/seo/metadata";
import { find } from "@/lib/site";
import { SENTINEL, staticParams } from "@/lib/site/routes";
import { LandingPageTemplate } from "@/templates/LandingPage";

export const dynamicParams = false;
export const generateStaticParams = () => staticParams("landingPages", "landing-pages");

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("landing-pages", slug);
  if (!item) return {};
  return buildMetadata({ ...item.seo, path: `/lp/${item.slug}` });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const item = slug === SENTINEL ? undefined : find("landing-pages", slug);
  if (!item) notFound();
  return <LandingPageTemplate item={item} />;
}
