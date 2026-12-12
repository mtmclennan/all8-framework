import type { Qa } from "@/lib/content/schemas";

import { Prose } from "./Prose";

/**
 * Questions and answers rendered as native disclosure widgets: keyboard and
 * screen-reader accessible, no JavaScript, and the answer text is in the HTML
 * for crawlers. `open` renders answers expanded (use for short lists).
 */
export function QaList({ items, open = false }: { items: Qa[]; open?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
      {items.map((q) => (
        <details key={q.question} open={open} className="group py-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
            <span>{q.question}</span>
            <span aria-hidden="true" className="text-2xl leading-none transition-transform group-open:rotate-45">+</span>
          </summary>
          <Prose markdown={q.answer} className="mt-3" />
        </details>
      ))}
    </div>
  );
}
