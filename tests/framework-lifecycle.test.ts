import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * `scripts/framework.mjs` against real git repositories in a temp folder:
 * a small synthetic "template" with tagged releases, and customer repos
 * initialised from it exactly as a customer would be.
 */
const ROOT = process.cwd();
const id = { name: "t", email: "t@t.invalid" };
const g = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", `user.name=${id.name}`, "-c", `user.email=${id.email}`, "-c", "tag.gpgSign=false", "-c", "commit.gpgSign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const write = (dir: string, f: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
  fs.writeFileSync(path.join(dir, f), text);
};
const read = (dir: string, f: string) => fs.readFileSync(path.join(dir, f), "utf8");
const fw = (cwd: string, ...args: string[]) => {
  const r = spawnSync("node", ["scripts/framework.mjs", ...args], { cwd, encoding: "utf8", env: { ...process.env, ...(args.includes("__fail") ? { ALL8_UPGRADE_FAIL_AFTER: "1" } : {}) } });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const tmpdirs: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  tmpdirs.push(d);
  return d;
};

let tpl: string;
/** Releases a new template version with the given file changes as an annotated tag. */
function release(version: string, files: Record<string, string | null> = {}, opts: { lightweight?: boolean; tagName?: string } = {}) {
  write(tpl, "VERSION", `${version}\n`);
  for (const [f, text] of Object.entries(files)) {
    if (text === null) fs.rmSync(path.join(tpl, f));
    else write(tpl, f, text);
  }
  g(tpl, "add", "-A");
  g(tpl, "commit", "-qm", `release ${version}`);
  const tag = opts.tagName ?? `v${version}`;
  if (opts.lightweight) g(tpl, "tag", tag);
  else g(tpl, "tag", "-a", tag, "-m", tag);
  return g(tpl, "rev-parse", "HEAD");
}

/** A customer repo created from the template's current tree (no shared history), initialised and committed. */
function customer(): string {
  const dir = tmp("all8-cust-");
  for (const f of g(tpl, "ls-files").split("\n")) write(dir, f, read(tpl, f));
  g(dir, "init", "-q", "-b", "main");
  const r = fw(dir, "init", "acme", "Acme Mechanical", "https://www.acme.example", "--ownership", "customer", "--owners", "@acme-co/web");
  expect(r.code, r.out).toBe(0);
  g(dir, "add", "-A");
  g(dir, "commit", "-qm", "init");
  return dir;
}

beforeEach(() => {
  tpl = tmp("all8-tpl-");
  g(tpl, "init", "-q", "-b", "main");
  write(tpl, "framework.manifest.json", read(ROOT, "framework.manifest.json"));
  write(tpl, "scripts/framework.mjs", read(ROOT, "scripts/framework.mjs"));
  write(tpl, "scripts/new-site.mjs", read(ROOT, "scripts/new-site.mjs"));
  write(tpl, "docs/templates/deploy.example.json", read(ROOT, "docs/templates/deploy.example.json"));
  write(tpl, "docs/templates/theme.example.css", read(ROOT, "docs/templates/theme.example.css"));
  write(tpl, "sites/demo/site.json", '{"demo":true}\n');
  write(tpl, "src/a.ts", "export const a = 1;\n");
  write(tpl, "src/b.ts", "export const b = 1;\n");
  write(tpl, "worker/migrations/0001_init.sql", "-- 1\n");
  write(tpl, "README.md", "# template\n");
  write(tpl, "PROGRESS.md", "template only\n");
  release("0.1.0");
  return () => tmpdirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
});

describe("framework init", () => {
  it("writes ownership-specific CODEOWNERS and never makes ALL8 a mandatory reviewer of a customer-managed repo", () => {
    const c = customer();
    expect(read(c, ".github/CODEOWNERS")).toMatch(/^\* @acme-co\/web$/m);
    expect(read(c, ".github/CODEOWNERS")).not.toMatch(/mtmclennan|@all8/i);
    expect(JSON.parse(read(c, ".all8/ownership.json"))).toMatchObject({ arrangement: "customer", frameworkReviewers: [] });
    expect(fs.existsSync(path.join(c, "PROGRESS.md"))).toBe(false); // template-only file removed
  });

  it("all8 and hybrid arrangements require explicit reviewer handles", () => {
    const dir = tmp("all8-own-");
    for (const f of g(tpl, "ls-files").split("\n")) write(dir, f, read(tpl, f));
    g(dir, "init", "-q");
    expect(fw(dir, "init", "x", "X", "https://x.example", "--ownership", "all8").out).toMatch(/--owners is required/);
    expect(fw(dir, "init", "x", "X", "https://x.example", "--ownership", "hybrid", "--owners", "not a handle").out).toMatch(/not a GitHub/);
    expect(fw(dir, "init", "x", "X", "https://x.example", "--ownership", "hybrid", "--owners", "@all8-dev", "--content-owners", "@x-co/office").code).toBe(0);
    const owners = read(dir, ".github/CODEOWNERS");
    expect(owners).toMatch(/^\/worker\/ @all8-dev$/m);
    expect(owners).toMatch(/^\/sites\/\*\/content\/ @x-co\/office$/m);
  });
});

describe("framework upgrade", () => {
  it("records the release tag and exact commit; repeated upgrades to the same tag are no-ops", () => {
    const c = customer();
    const sha = release("0.2.0", { "src/a.ts": "export const a = 2;\n" });
    const r = fw(c, "upgrade", tpl, "--ref", "v0.2.0");
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(read(c, ".all8/framework.json")).release).toMatchObject({ tag: "v0.2.0", commit: sha });
    expect(read(c, "src/a.ts")).toContain("2");
    g(c, "add", "-A");
    g(c, "commit", "-qm", "up");
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").out).toMatch(/already on v0\.2\.0/);
    release("0.3.0", { "src/b.ts": "export const b = 3;\n" });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.3.0").code).toBe(0);
    expect(JSON.parse(read(c, ".all8/framework.json"))).toMatchObject({ framework: "0.3.0", previous: { framework: "0.2.0" } });
  });

  it("a local edit to a file the release does NOT change stays flagged after the upgrade (never folded into the baseline)", () => {
    const c = customer();
    write(c, "src/b.ts", "export const b = 'local hack';\n");
    g(c, "commit", "-qam", "local hack");
    release("0.2.0", { "src/a.ts": "export const a = 2;\n" });
    const r = fw(c, "upgrade", tpl, "--ref", "v0.2.0");
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/Locally modified framework files this release does not change[\s\S]*src\/b\.ts/);
    expect(read(c, "src/b.ts")).toContain("local hack");
    g(c, "add", "-A");
    g(c, "commit", "-qm", "up");
    const st = fw(c, "status");
    expect(st.code).toBe(2);
    expect(st.out).toMatch(/modified src\/b\.ts/);
    // …and it blocks the next release that does change it.
    release("0.3.0", { "src/b.ts": "export const b = 3;\n" });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.3.0").out).toMatch(/changed locally and by the release: src\/b\.ts/);
  });

  it("a local edit to a file the release changes blocks; --force keeps the local copy", () => {
    const c = customer();
    write(c, "src/a.ts", "export const a = 'mine';\n");
    g(c, "commit", "-qam", "mine");
    release("0.2.0", { "src/a.ts": "export const a = 2;\n" });
    const r = fw(c, "upgrade", tpl, "--ref", "v0.2.0");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/changed locally and by the release: src\/a\.ts/);
    expect(read(c, "src/a.ts")).toContain("mine");
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0", "--force").code).toBe(0);
    expect(read(c, "src/a.ts")).toContain("2");
    expect(read(c, ".all8/conflicts/v0.1.0/src/a.ts")).toContain("mine");
  });

  it("a new framework file that collides with an existing local file blocks", () => {
    const c = customer();
    write(c, "src/new.ts", "customer's own file\n");
    g(c, "add", "-A");
    g(c, "commit", "-qm", "own file");
    release("0.2.0", { "src/new.ts": "framework file\n" });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").out).toMatch(/collides with a local file: src\/new\.ts/);
    expect(read(c, "src/new.ts")).toContain("customer");
  });

  it("deletes files the release removed", () => {
    const c = customer();
    release("0.2.0", { "src/b.ts": null });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").code).toBe(0);
    expect(fs.existsSync(path.join(c, "src/b.ts"))).toBe(false);
    expect(JSON.parse(read(c, ".all8/framework.json")).files).not.toHaveProperty("src/b.ts");
  });

  it("blocks removal of a locally edited file", () => {
    const c = customer();
    write(c, "src/b.ts", "edited\n");
    g(c, "commit", "-qam", "edit b");
    release("0.2.0", { "src/b.ts": null });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").out).toMatch(/changed locally and by the release: src\/b\.ts/);
    expect(fs.existsSync(path.join(c, "src/b.ts"))).toBe(true);
  });

  it("never touches customer-owned files, even if a release ships them", () => {
    const c = customer();
    const before = { site: read(c, "sites/acme/site.json"), owners: read(c, ".github/CODEOWNERS"), readme: read(c, "README.md") };
    const manifest = JSON.parse(read(tpl, "framework.manifest.json"));
    manifest.framework.push("sites", ".github", "README.md"); // a hostile or mistaken manifest
    release("0.2.0", { "framework.manifest.json": JSON.stringify(manifest), "sites/acme/site.json": '{"hijacked":true}', ".github/CODEOWNERS": "* @someone-else\n", "README.md": "# replaced\n", "src/a.ts": "export const a = 2;\n" });
    const r = fw(c, "upgrade", tpl, "--ref", "v0.2.0");
    expect(r.code, r.out).toBe(0);
    expect(read(c, "sites/acme/site.json")).toBe(before.site);
    expect(read(c, ".github/CODEOWNERS")).toBe(before.owners);
    expect(read(c, "README.md")).toBe(before.readme);
    expect(read(c, "src/a.ts")).toContain("2");
  });

  it("refuses invalid references: branches, unknown tags, non-semver names, lightweight tags and mislabelled versions", () => {
    const c = customer();
    release("0.2.0", { "src/a.ts": "2\n" });
    g(tpl, "branch", "feature-x");
    expect(fw(c, "upgrade", tpl, "--ref", "main").out).toMatch(/not a release tag/);
    expect(fw(c, "upgrade", tpl, "--ref", "feature-x").out).toMatch(/not a release tag/);
    expect(fw(c, "upgrade", tpl, "--ref", "v9.9.9").out).toMatch(/does not exist/);
    release("0.3.0", { "src/a.ts": "3\n" }, { lightweight: true });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.3.0").out).toMatch(/lightweight tag/);
    release("0.4.0", { "src/a.ts": "4\n" }, { tagName: "v0.5.0" });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.5.0").out).toMatch(/contains VERSION 0\.4\.0/);
    // A branch whose name looks like a tag is not a tag.
    g(tpl, "branch", "v0.6.0");
    expect(fw(c, "upgrade", tpl, "--ref", "v0.6.0").out).toMatch(/does not exist/);
    expect(read(c, "src/a.ts")).toContain("a = 1");
  });

  it("refuses downgrades unless explicitly allowed", () => {
    const c = customer();
    release("0.2.0", { "src/a.ts": "2\n" });
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").code).toBe(0);
    g(c, "add", "-A");
    g(c, "commit", "-qm", "up");
    expect(fw(c, "upgrade", tpl, "--ref", "v0.1.0").out).toMatch(/older than the installed/);
  });

  it("requires a clean working tree", () => {
    const c = customer();
    release("0.2.0", { "src/a.ts": "2\n" });
    write(c, "sites/acme/content/pages.json", "{}\n");
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").out).toMatch(/uncommitted changes/);
  });

  it("an interrupted upgrade is detected, blocks further upgrades, and `abort` restores the last commit exactly", () => {
    const c = customer();
    const head = g(c, "rev-parse", "HEAD");
    release("0.2.0", { "src/a.ts": "2\n", "src/b.ts": "2\n" });
    const r = fw(c, "upgrade", tpl, "--ref", "v0.2.0", "__fail");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/abort/);
    expect(fs.existsSync(path.join(c, ".all8/upgrade-in-progress.json"))).toBe(true);
    expect(fw(c, "status").out).toMatch(/interrupted/);
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").out).toMatch(/interrupted/);
    expect(fw(c, "abort").code).toBe(0);
    expect(g(c, "status", "--porcelain")).toBe("");
    expect(g(c, "rev-parse", "HEAD")).toBe(head);
    expect(read(c, "src/a.ts")).toContain("a = 1");
    expect(fw(c, "upgrade", tpl, "--ref", "v0.2.0").code).toBe(0);
  });

  it("leaves no temporary clone behind after success, refusal or dry run", () => {
    const before = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("all8-upgrade-")).length;
    const c = customer();
    release("0.2.0", { "src/a.ts": "2\n" });
    fw(c, "upgrade", tpl, "--ref", "v0.2.0", "--dry-run");
    fw(c, "upgrade", tpl, "--ref", "v9.9.9");
    write(c, "src/a.ts", "x\n");
    g(c, "commit", "-qam", "x");
    fw(c, "upgrade", tpl, "--ref", "v0.2.0"); // blocked
    g(c, "reset", "-q", "--hard", "HEAD~1");
    fw(c, "upgrade", tpl, "--ref", "v0.2.0"); // success
    expect(fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("all8-upgrade-")).length).toBe(before);
  });
});
