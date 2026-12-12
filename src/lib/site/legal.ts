import "server-only";

import fs from "node:fs";
import path from "node:path";

import { resolveSiteId } from "@/lib/content/repository";

/** Legal pages are plain Markdown in sites/<id>/content/legal/, reviewed by the business. */
export function legalDoc(name: "privacy" | "accessibility" | "terms"): string | undefined {
  const file = path.join(process.cwd(), "sites", resolveSiteId(), "content", "legal", `${name}.md`);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
}
