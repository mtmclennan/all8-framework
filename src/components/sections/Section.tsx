import type { ReactNode } from "react";

export function Section({ id, title, intro, children, tone = "default", headingLevel = 2, stickyCta }: { id?: string; title?: string; intro?: string; children: ReactNode; tone?: "default" | "alt" | "dark"; headingLevel?: 2 | 3; stickyCta?: string }) {
  const toneCls = tone === "alt" ? "bg-[var(--color-surface-alt)]" : tone === "dark" ? "on-dark bg-[var(--color-surface-dark)] text-[var(--color-on-dark)] [&_h2]:text-[var(--color-on-dark)] [&_h3]:text-[var(--color-on-dark)]" : "";
  const H = headingLevel === 2 ? "h2" : "h3";
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={title ? headingId : undefined} className={`section-y scroll-mt-20 ${toneCls}`} data-sticky-cta={stickyCta}>
      <div className="container-site">
        {title && (
          <H id={headingId} className="text-2xl font-bold md:text-3xl">
            {title}
          </H>
        )}
        {intro && <p className="mt-3 max-w-2xl text-lg opacity-90">{intro}</p>}
        <div className={title || intro ? "mt-8" : ""}>{children}</div>
      </div>
    </section>
  );
}
