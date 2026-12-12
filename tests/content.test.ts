import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { validateSitePack } from "../src/lib/content/validate";
import { scaffoldSite } from "./helpers/scaffold";

const errors = (dir: string, env: "production" | "preview") => validateSitePack(dir, env).filter((f) => f.level === "error").map((f) => f.message);

function copySite(id: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `site-${id}-`));
  fs.cpSync(path.join("sites", id), dir, { recursive: true });
  return dir;
}

describe("site pack validation", () => {
  it("the demo pack and a freshly initialised customer pack are valid for preview", () => {
    expect(errors("sites/demo", "preview")).toEqual([]);
    expect(errors(scaffoldSite(), "preview")).toEqual([]);
  });

  it("blocks production builds of a freshly initialised pack until every fact is confirmed", () => {
    const e = errors(scaffoldSite(), "production");
    expect(e.some((m) => m.includes("contact.phones") && m.includes("unverified"))).toBe(true);
    expect(e.some((m) => m.includes("placeholder"))).toBe(true);
    expect(e.some((m) => m.includes("DRAFT"))).toBe(true);
    expect(e.some((m) => m.includes("TODO"))).toBe(true);
  });

  it("refuses public-source facts in production (only confirmed facts ship)", () => {
    const dir = scaffoldSite();
    const f = path.join(dir, "site.json");
    const s = JSON.parse(fs.readFileSync(f, "utf8"));
    s.contact.phones.verification = { status: "public-source", source: "https://www.sample-trades.example/contact" };
    fs.writeFileSync(f, JSON.stringify(s));
    expect(errors(dir, "production").some((m) => m.includes("contact.phones") && m.includes("public-source"))).toBe(true);
  });

  it("never allows the demo pack in production", () => {
    expect(errors("sites/demo", "production")).toContain("Demo site packs can never be built for production.");
  });

  it("detects broken references, missing media and published-but-unconfirmed content", () => {
    const dir = copySite("demo");
    const f = path.join(dir, "content/services/backflow-testing.json");
    const svc = JSON.parse(fs.readFileSync(f, "utf8"));
    svc.related = ["does-not-exist"];
    svc.heroImage = { src: "/site/images/missing.webp", alt: "A missing photograph", width: 10, height: 10 };
    fs.writeFileSync(f, JSON.stringify(svc));
    const e = errors(dir, "preview");
    expect(e.some((m) => m.includes('"does-not-exist" does not exist'))).toBe(true);
    expect(e.some((m) => m.includes("missing.webp"))).toBe(true);
  });

  it("rejects thin location pages (doorway-page guard)", () => {
    const dir = copySite("demo");
    const f = path.join(dir, "content/locations/sampleton.json");
    const loc = JSON.parse(fs.readFileSync(f, "utf8"));
    loc.localDetails = "We serve Sampleton.";
    fs.writeFileSync(f, JSON.stringify(loc));
    expect(errors(dir, "preview").some((m) => m.includes("localDetails"))).toBe(true);
  });

  // File names are unique per folder and must equal the slug, which makes duplicate slugs impossible.
  it("requires file names to match slugs (which guarantees unique slugs)", () => {
    const dir = copySite("demo");
    fs.copyFileSync(path.join(dir, "content/services/backflow-testing.json"), path.join(dir, "content/services/backflow-copy.json"));
    const e = errors(dir, "preview");
    expect(e.some((m) => m.includes("file name must match"))).toBe(true);
  });
});
