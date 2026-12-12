/**
 * Crawler policy. Search crawlers (including AI *search* crawlers) are
 * separated from model-*training* crawlers so a business can appear in AI
 * answers without donating content to training. Lists change; review them
 * against each vendor's documentation when updating (docs/seo/ai-crawlers.md).
 */
export const AI_SEARCH_BOTS = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Claude-SearchBot", "Claude-User"];
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot", "meta-externalagent", "Bytespider"];

export type RobotsRule = { userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[] };

export function robotsRules(opts: { production: boolean; allowAiSearch: boolean; allowAiTraining: boolean }): RobotsRule[] {
  if (!opts.production) return [{ userAgent: "*", disallow: "/" }];
  const rules: RobotsRule[] = [{ userAgent: "*", allow: "/", disallow: ["/api/", "/thank-you"] }];
  if (!opts.allowAiSearch) rules.push({ userAgent: AI_SEARCH_BOTS, disallow: "/" });
  if (!opts.allowAiTraining) rules.push({ userAgent: AI_TRAINING_BOTS, disallow: "/" });
  return rules;
}
