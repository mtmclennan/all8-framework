/**
 * Claims linter: flags wording that is usually unsupported marketing, invented
 * proof or a promise the business may not be able to keep. Each hit must be
 * either removed or backed by a confirmed source. Errors block production
 * builds; warnings are shown in previews and pull requests.
 */
export type ClaimHit = { level: "error" | "warning"; rule: string; text: string; message: string };

const RULES: Array<{ rule: string; level: "error" | "warning"; re: RegExp; message: string }> = [
  { rule: "superlative", level: "warning", re: /\b(industry[- ]leading|industry leader|world[- ]class|best[- ]in[- ]class|#\s?1\b|number one|leading provider|premier|unmatched|unparalleled|second to none)\b/i, message: "Unsupported superlative — replace with a specific, verifiable fact." },
  { rule: "best", level: "warning", re: /\bthe best\b/i, message: "\"The best\" is unverifiable — say what is actually different." },
  { rule: "guarantee", level: "error", re: /\b(guarantee[ds]?|guaranteed|warrant(y|ies)|100%\s*(satisf|safe|accurate)|risk[- ]free)\b/i, message: "Guarantees and warranties are commitments; only publish exact, confirmed terms." },
  { rule: "cheapest", level: "error", re: /\b(cheapest|lowest price[sd]?|best price[sd]?|price match)\b/i, message: "Price claims need a confirmed, current basis." },
  { rule: "statistic", level: "warning", re: /\b\d{1,3}(,\d{3})*\+?\s*(projects|customers|clients|jobs|happy|years)\b|\b\d{1,3}\s*%/i, message: "Numbers (counts, years, percentages) must come from the business — confirm and record the source." },
  { rule: "years", level: "warning", re: /\b(over|more than)\s+\d+\s+years\b|\bsince\s+(19|20)\d{2}\b|\bestablished in\b/i, message: "Years in business must be confirmed (see site.json foundingYear)." },
  { rule: "credential", level: "warning", re: /\b(certified|licensed|accredited|insured|bonded|ISO\s?\d{4,5}|COR|WSIB|OSHA|ANSI|CSA)\b/i, message: "Credentials and insurance claims must match confirmed site.json credentials." },
  { rule: "urgency", level: "error", re: /\b(act now|limited time|only \d+ (spots|left)|hurry|offer ends|today only)\b/i, message: "Fake urgency is not allowed." },
  { rule: "ai-filler", level: "warning", re: /\b(in today'?s fast[- ]paced|look no further|we pride ourselves|one[- ]stop[- ]shop|cutting[- ]edge|seamless(ly)?|elevate your|unlock the power|state[- ]of[- ]the[- ]art|tailored solutions|comprehensive solutions)\b/i, message: "Generic filler — say what you actually do." },
  { rule: "welcome", level: "warning", re: /\bwelcome to our (web)?site\b/i, message: "Lead with what you do, not a welcome." },
];

export function lintClaims(text: string): ClaimHit[] {
  const hits: ClaimHit[] = [];
  for (const r of RULES) {
    const m = text.match(r.re);
    if (m) hits.push({ level: r.level, rule: r.rule, text: m[0], message: r.message });
  }
  return hits;
}

/** Collects every human-readable string in a content object (keys ignored). */
export function collectStrings(value: unknown, skip = new Set(["slug", "src", "status", "source", "checkedOn", "updatedOn", "publishedOn", "completedOn", "campaignId", "variant", "id", "note", "canonicalPath"])): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap((v) => collectStrings(v, skip));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => (skip.has(k) || k.startsWith("__") ? [] : collectStrings(v, skip)));
  return [];
}
