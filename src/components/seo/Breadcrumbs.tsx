import Link from "next/link";

import type { Crumb } from "@/lib/schema/graph";

/** Visible breadcrumb trail; the matching BreadcrumbList JSON-LD is built from the same crumbs. */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="container-site pt-6 text-sm">
      <ol className="flex flex-wrap gap-x-2 gap-y-1 text-[var(--color-ink-muted)]">
        {crumbs.map((c, i) => (
          <li key={c.path} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true">/</span>}
            {i === crumbs.length - 1 ? (
              <span aria-current="page">{c.name}</span>
            ) : (
              <Link href={c.path} className="underline hover:text-[var(--color-ink)]">{c.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
