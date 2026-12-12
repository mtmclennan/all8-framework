import type { Image } from "@/lib/content/schemas";
import { media } from "@/lib/site/media";

/**
 * Responsive image with explicit dimensions (no layout shift). WebP variants
 * and srcset come from the build-time media pipeline (scripts/media.ts).
 * `priority` for the LCP image only; everything else lazy-loads.
 */
export function Picture({ image, priority = false, className = "", sizes = "(min-width: 72rem) 72rem, 100vw" }: { image: Image; priority?: boolean; className?: string; sizes?: string }) {
  const m = media().images[image.src];
  const best = m?.variants.at(-1)?.src;
  return (
    <img
      src={best ?? image.src}
      srcSet={m?.variants.length ? m.variants.map((v) => `${v.src} ${v.w}w`).join(", ") : undefined}
      alt={image.alt}
      width={image.width}
      height={image.height}
      sizes={sizes}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding={priority ? "sync" : "async"}
      className={`h-auto w-full ${className}`}
    />
  );
}
