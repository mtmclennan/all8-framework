import Link from "next/link";
import { ArrowRight } from "@/components/icons";

export type CardItem = { title: string; body: string; href?: string };

/** Static cards look static; only linked cards get link affordances. */
export function CardGrid({ items, columns = 3, headingLevel = 3 }: { items: CardItem[]; columns?: 2 | 3; headingLevel?: 2 | 3 }) {
  if (!items.length) return null;
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 ${columns === 3 ? "lg:grid-cols-3" : ""}`}>
      {items.map((it) => (
        <li key={it.title}>
          {it.href ? (
            <Link href={it.href} className="card card-link h-full">
              <H className="flex items-center justify-between gap-2 text-lg font-bold">
                {it.title}
                <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-[var(--color-brand)]" />
              </H>
              <p className="mt-2 text-[var(--color-ink-muted)]">{it.body}</p>
            </Link>
          ) : (
            <div className="card h-full">
              <H className="text-lg font-bold">{it.title}</H>
              <p className="mt-2 text-[var(--color-ink-muted)]">{it.body}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
