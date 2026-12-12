import type { ReactNode } from "react";

import { Picture } from "@/components/content/Picture";
import type { Image } from "@/lib/content/schemas";
import { site } from "@/lib/site";

/**
 * The first screen answers: what is this, is it for me, where, how do I get in
 * touch. Three site-level layouts (site.json → layout.hero):
 *  split   – text beside the image (default)
 *  stacked – text first, wide image below
 *  band    – dark full-width band, image beside on large screens
 */
export function Hero({ eyebrow, title, lede, image, actions, children, aside }: { eyebrow?: string; title: string; lede: string; image?: Image; actions?: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  const variant = site().layout.hero;
  const dark = variant === "band";
  const text = (
    <div className="max-w-3xl">
      {eyebrow && <p className={dark ? "eyebrow text-[var(--color-brand-bright)]" : "eyebrow"}>{eyebrow}</p>}
      <h1 className={`mt-2 text-3xl font-bold sm:text-4xl md:text-5xl ${dark ? "text-[var(--color-on-dark)]" : ""}`}>{title}</h1>
      <p className={`mt-4 text-lg md:text-xl ${dark ? "opacity-90" : "text-[var(--color-ink-muted)]"}`}>{lede}</p>
      {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
  const pic = image ? <Picture image={image} priority className="rounded-[var(--radius-card)] object-cover" sizes={variant === "stacked" ? "(min-width: 72rem) 72rem, 100vw" : "(min-width: 64rem) 34rem, 100vw"} /> : null;
  const side = aside ?? pic;
  return (
    <section className={dark ? "on-dark bg-[var(--color-surface-dark)] text-[var(--color-on-dark)]" : "bg-[var(--color-surface-alt)]"}>
      {variant === "stacked" ? (
        <div className="container-site py-10 md:py-14">
          {text}
          {aside && <div className="mt-8">{aside}</div>}
          {pic && <div className="mt-8">{pic}</div>}
        </div>
      ) : (
        <div className={`container-site grid items-center gap-8 py-10 md:py-16 ${side ? "lg:grid-cols-[1.15fr_1fr]" : ""}`}>
          {text}
          {side}
        </div>
      )}
    </section>
  );
}
