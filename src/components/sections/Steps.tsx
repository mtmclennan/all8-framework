export function Steps({ steps }: { steps: Array<{ title: string; body: string }> }) {
  if (!steps.length) return null;
  return (
    <ol className="grid gap-6 md:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-4">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-action)] font-bold text-white">{i + 1}</span>
          <div>
            <h3 className="font-bold">{s.title}</h3>
            <p className="mt-1 text-[var(--color-ink-muted)]">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
