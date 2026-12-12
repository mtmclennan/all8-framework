import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { lintClaims } from "../src/lib/content/claims";
import { generateWranglerConfig, preflightDeploy, requiredSecrets } from "../src/lib/deploy/config";
import { readConfig } from "../src/lib/deploy/runtime";
import { toCsv } from "../src/lib/ops/queries";
import { scaffoldSite } from "./helpers/scaffold";

const copy = (id: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `deploy-${id}-`));
  fs.cpSync(path.join("sites", id), dir, { recursive: true });
  return dir;
};

describe("worker config generation", () => {
  it("derives everything from the selected site pack", () => {
    const sample = generateWranglerConfig(scaffoldSite(), "production");
    expect(sample.name).toBe("sample-site");
    expect(sample.vars.SITE_ID).toBe("sample");
    expect(sample.vars.DEPLOYMENT_ENV).toBe("production");
    expect(sample.vars.ALLOWED_ORIGINS?.split(",")).toContain("www.sample-trades.example");
    const demo = generateWranglerConfig("sites/demo", "preview");
    expect(demo.name).toBe("all8-demo-site-preview");
    expect(demo.vars.REQUIRED_DESTINATIONS).toBe("email:internal,email:ack");
    expect(JSON.parse(demo.vars.ACK_TEMPLATE!).subject).toContain("demo");
    expect(demo.r2_buckets?.[0]?.binding).toBe("UPLOADS");
  });
  it("routes 410 Gone paths through the Worker", () => {
    const demo = generateWranglerConfig("sites/demo", "preview");
    expect(demo.assets.run_worker_first).toEqual(["/api/*", "/discontinued-offer"]);
    expect(demo.vars.GONE_PATHS).toBe("/discontinued-offer");
  });
  it("carries form definitions to the Worker for server-side enforcement", () => {
    const demo = generateWranglerConfig("sites/demo", "preview");
    const f = JSON.parse(demo.vars.FORM_DEFINITIONS ?? "{}");
    expect(f.definitions.quote.fields.phone).toBe("required");
    expect(f.services).toContain("boiler-replacement");
  });
  it("generated vars pass the Worker's own validator once secrets exist", () => {
    const demo = generateWranglerConfig("sites/demo", "preview");
    const secrets = Object.fromEntries(requiredSecrets("sites/demo", "preview").map((s) => [s, "x"]));
    expect(readConfig({ ...demo.vars, ...secrets, UPLOADS: {} } as never).problems).toEqual([]);
  });
});

describe("preflight", () => {
  it("blocks a new customer's production deploy while ids are placeholders and Turnstile is unset", () => {
    const msgs = preflightDeploy(scaffoldSite(), "production").filter((f) => f.level === "error").map((f) => f.message);
    expect(msgs.some((m) => m.includes("d1DatabaseId is a placeholder"))).toBe(true);
    expect(msgs.some((m) => m.includes("turnstileSiteKey"))).toBe(true);
  });
  it("never allows the demo in production", () => {
    expect(preflightDeploy("sites/demo", "production").map((f) => f.message)).toContain("Demo sites cannot be deployed to production.");
  });
  it("requires approved acknowledgment wording and an uploads bucket when forms use them", () => {
    const dir = copy("demo");
    const d = JSON.parse(fs.readFileSync(path.join(dir, "deploy.json"), "utf8"));
    delete d.preview.uploadsBucket;
    fs.writeFileSync(path.join(dir, "deploy.json"), JSON.stringify(d));
    expect(preflightDeploy(dir, "preview").map((f) => f.message).some((m) => m.includes("uploadsBucket"))).toBe(true);
  });
  it("lists the secrets each target needs", () => {
    expect(requiredSecrets(scaffoldSite(), "production").sort()).toEqual(["ALERT_WEBHOOK_URL", "BREVO_API_KEY", "HASH_SALT", "HEALTH_TOKEN", "TURNSTILE_SECRET"]);
  });
});

describe("framework isolation", () => {
  it("framework code contains no customer-specific names or hosts", () => {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "generated" ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
    // site-theme.css is the gitignored copy of the selected site's theme, written by prepare-site.
    const files = ["src", "worker/src", "scripts"].flatMap((d) => walk(d)).filter((f) => !f.endsWith("site-theme.css"));
    // Every site pack's public name, legal name and host is customer data: none may appear in framework code.
    const terms = fs
      .readdirSync("sites")
      .filter((d) => fs.existsSync(path.join("sites", d, "site.json")))
      .flatMap((d) => {
        const s = JSON.parse(fs.readFileSync(path.join("sites", d, "site.json"), "utf8"));
        return [s.publicName, s.legalName?.value, s.canonicalOrigin && new URL(s.canonicalOrigin).hostname].filter((t): t is string => typeof t === "string" && t.length > 3);
      })
      .map((t) => t.replace(/\s*\((demo|demonstration)\)\s*$/i, "").toLowerCase());
    expect(terms).toContain("harbourline mechanical");
    expect(terms.length).toBeGreaterThan(0);
    const offenders = files.filter((f) => !f.includes("generate-demo-site") && terms.some((t) => fs.readFileSync(f, "utf8").toLowerCase().includes(t)));
    expect(offenders).toEqual([]);
  });
});

describe("claims linter", () => {
  it("flags superlatives, guarantees, urgency and unsourced numbers", () => {
    expect(lintClaims("The industry leader in rigging").map((h) => h.rule)).toContain("superlative");
    expect(lintClaims("Satisfaction guaranteed").find((h) => h.rule === "guarantee")?.level).toBe("error");
    expect(lintClaims("Act now — limited time").map((h) => h.rule)).toContain("urgency");
    expect(lintClaims("Over 500 projects completed").map((h) => h.rule)).toContain("statistic");
    expect(lintClaims("We pride ourselves on seamless service").map((h) => h.rule)).toContain("ai-filler");
  });
  it("leaves plain, specific copy alone", () => {
    expect(lintClaims("We remove ferrous and non-ferrous scrap and clean the site for lease.")).toEqual([]);
  });
});

describe("ops CSV export", () => {
  it("neutralises spreadsheet formula injection and quotes safely", () => {
    const csv = toCsv([{ name: '=HYPERLINK("http://evil")', message: 'Line one\nsays "hi", ok' }]);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain(`"Line one\nsays ""hi"", ok"`);
  });
});
