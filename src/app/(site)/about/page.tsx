import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Prose } from "@/components/content/Prose";
import { CtaBand } from "@/components/sections/CtaBand";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildMetadata } from "@/lib/seo/metadata";
import { breadcrumbs, graph, ids, webPage } from "@/lib/schema/graph";
import { pages, site } from "@/lib/site";

export function generateMetadata(): Metadata {
  const a = pages().about;
  return a ? buildMetadata({ ...a.seo, path: "/about" }) : {};
}

export default function AboutPage() {
  const a = pages().about;
  if (!a) notFound();
  const cfg = site();
  const crumbs = [{ name: "Home", path: "/" }, { name: "About", path: "/about" }];
  return (
    <>
      <Breadcrumbs crumbs={crumbs} />
      <div className="container-site section-y max-w-3xl">
        <h1 className="text-3xl font-bold md:text-4xl">{a.h1}</h1>
        <Prose markdown={a.body} className="mt-6" />
      </div>
      <CtaBand heading={`Work with ${cfg.publicName}`} location="about_final" />
      <JsonLd data={graph([webPage(cfg, { path: "/about", name: a.seo.title, description: a.seo.description, type: "AboutPage", hasBreadcrumb: true, about: ids(cfg.canonicalOrigin).org }), breadcrumbs(cfg, crumbs)])} />
    </>
  );
}
