import { Check, Minus } from "@/components/icons";

export function BulletList({ items, kind = "check" }: { items: string[]; kind?: "check" | "minus" | "plain" }) {
  if (!items.length) return null;
  const Icon = kind === "check" ? Check : kind === "minus" ? Minus : null;
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          {Icon ? <Icon aria-hidden="true" className="mt-1 size-4 shrink-0 text-[var(--color-brand)]" /> : <span aria-hidden="true">•</span>}
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}
