import type { Testimonial } from "@/lib/content/schemas";

export function Testimonials({ items }: { items: Testimonial[] }) {
  if (!items.length) return null;
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {items.map((t) => (
        <li key={t.id}>
          <figure className="card h-full">
            <blockquote className="text-lg">“{t.quote}”</blockquote>
            {(t.name || t.role || t.company) && (
              <figcaption className="mt-4 text-sm text-[var(--color-ink-muted)]">
                {[t.name, t.role, t.company, t.locality].filter(Boolean).join(", ")}
              </figcaption>
            )}
          </figure>
        </li>
      ))}
    </ul>
  );
}
