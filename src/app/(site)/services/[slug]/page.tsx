import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { buildMetadata } from "@/lib/seo/metadata";
import { find } from "@/lib/site";
import { SENTINEL, staticParams } from "@/lib/site/routes";
import { ServicePage } from "@/templates/ServicePage";

export const dynamicParams = false;
export const generateStaticParams = () => staticParams("services", "services");

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = slug === SENTINEL ? undefined : find("services", slug);
  if (!s) return {};
  return buildMetadata({ ...s.seo, path: `/services/${s.slug}` });
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const s = slug === SENTINEL ? undefined : find("services", slug);
  if (!s) notFound();
  return <ServicePage s={s} />;
}
