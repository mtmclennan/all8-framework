import fs from "node:fs";

import { describe, expect, it } from "vitest";

/** WCAG 2.x contrast ratio. */
function contrast(a: string, b: string) {
  const lum = (h: string) => {
    const [r, g, bl] = [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

const tokens = (id: string) => Object.fromEntries([...fs.readFileSync(`sites/${id}/theme.css`, "utf8").matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));

describe.each(fs.readdirSync("sites").filter((d) => fs.existsSync(`sites/${d}/theme.css`)))("theme %s meets WCAG AA", (id) => {
  const t = tokens(id);
  it("white text on button fills ≥ 4.5:1", () => {
    expect(contrast("#FFFFFF", t["action"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#FFFFFF", t["action-strong"]!)).toBeGreaterThanOrEqual(4.5);
  });
  it("body and muted text ≥ 4.5:1 on both surfaces", () => {
    for (const bg of [t["surface"]!, t["surface-alt"]!]) {
      expect(contrast(t["ink"]!, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["ink-muted"]!, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["brand-strong"]!, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("text on dark surfaces ≥ 4.5:1 and focus ring ≥ 3:1", () => {
    expect(contrast(t["on-dark"]!, t["surface-dark"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["brand"]!, t["surface"]!)).toBeGreaterThanOrEqual(3);
  });
});
