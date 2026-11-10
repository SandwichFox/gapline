// Figures at a glance above a page's details, as formula1.com's stat boxes: a label, the figure
// big, a line about it, and the team colour down the side where it belongs to someone. However
// many there are, they share the row (two to a row on a phone).

import type { ReactNode } from 'react';

export function StatTiles({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3" data-testid={testId}>
      {children}
    </div>
  );
}

export function StatTile({
  label,
  value,
  sub,
  color,
  children,
  testId,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  /** A team colour down the left edge. */
  color?: string;
  /** Under the figure: a bar, say. */
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="relative min-w-0 overflow-hidden rounded-panel border border-line bg-surface-1 py-3 pr-3 pl-4"
      data-testid={testId}
    >
      {color ? (
        <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      ) : null}
      <div className="truncate font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
        {label}
      </div>
      <div className="mt-1.5 truncate font-display text-2xl leading-none font-extrabold tabular">{value}</div>
      {sub ? <div className="mt-1.5 truncate text-xs text-ink-2">{sub}</div> : null}
      {children}
    </div>
  );
}
