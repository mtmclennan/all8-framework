import { env } from "@/lib/site";

/** Visible on every non-production build so a preview can never be mistaken for the live site. */
export function PreviewBanner() {
  const e = env();
  if (e === "production") return null;
  return (
    <aside aria-label="Preview build notice" className="bg-amber-200 px-4 py-2 text-center text-sm font-semibold text-black">
      {e.toUpperCase()} BUILD — not public, not indexed.
    </aside>
  );
}
