import type { ReactNode } from 'react';

/** A titled box on the analysis and season pages. */
export function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="glass rounded-panel border border-line bg-surface-1 p-4">
      <h2 className="mb-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">{title}</h2>
      {children}
      {note ? <p className="mt-1 text-[0.6875rem] text-ink-3">{note}</p> : null}
    </section>
  );
}
