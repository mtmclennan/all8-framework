import { ShieldCheck } from "@/components/icons";

import { site } from "@/lib/site";

/**
 * Renders only credentials present in config. Production builds fail unless
 * each is confirmed (see validate.ts), so nothing unverified can appear live.
 */
export function TrustSignals() {
  const creds = site().credentials;
  if (!creds.length) return null;
  return (
    <ul className="flex flex-wrap gap-3" aria-label="Credentials">
      {creds.map((c) => (
        <li key={c.name} className="flex min-w-0 max-w-full items-center gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm font-semibold">
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--color-brand)]" />
          {c.name}
          {c.detail && <span className="min-w-0 font-normal text-[var(--color-ink-muted)]">— {c.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
