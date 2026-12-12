import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { faqPage, organization, service } from "../src/lib/schema/graph";
import { robotsRules } from "../src/lib/seo/robots";
import { SiteConfigSchema } from "../src/lib/site/schema";
import { ServiceSchema } from "../src/lib/content/schemas";

const load = (id: string) => SiteConfigSchema.parse(JSON.parse(fs.readFileSync(path.join("sites", id, "site.json"), "utf8")));

describe("structured data", () => {
  it("never publishes a non-public address", () => {
    const demo = load("demo");
    expect(demo.contact.addresses.value[0]?.public).toBe(false);
    expect(organization(demo).address).toBeUndefined();
  });
  it("uses stable @id references between entities", () => {
    const demo = load("demo");
    const s = ServiceSchema.parse(JSON.parse(fs.readFileSync("sites/demo/content/services/boiler-replacement.json", "utf8")));
    const node = service(demo, s, "/services/boiler-replacement");
    expect(node.provider).toEqual({ "@id": "https://demo-mechanical.example/#organization" });
    expect(organization(demo)["@id"]).toBe("https://demo-mechanical.example/#organization");
  });
  it("omits FAQPage unless the site opts in", () => {
    const demo = load("demo");
    expect(faqPage({ ...demo, seo: { ...demo.seo, faqStructuredData: false } }, [{ question: "What does it cost to move a press?", answer: "It depends on weight and access." }], "/x")).toBeUndefined();
    expect(faqPage({ ...demo, seo: { ...demo.seo, faqStructuredData: true } }, [{ question: "What does it cost to move a press?", answer: "It depends on weight and access." }], "/x")).toBeDefined();
  });
  it("never includes ratings or reviews", () => {
    expect(JSON.stringify(organization(load("demo")))).not.toMatch(/aggregateRating|review/i);
  });
});

describe("robots", () => {
  it("blocks everything outside production", () => {
    expect(robotsRules({ production: false, allowAiSearch: true, allowAiTraining: true })).toEqual([{ userAgent: "*", disallow: "/" }]);
  });
  it("separates AI search crawlers from training crawlers", () => {
    const rules = robotsRules({ production: true, allowAiSearch: true, allowAiTraining: false });
    const blocked = rules.flatMap((r) => (r.disallow === "/" ? [r.userAgent].flat() : []));
    expect(blocked).toContain("GPTBot");
    expect(blocked).not.toContain("OAI-SearchBot");
  });
});
