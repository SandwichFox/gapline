// The Broadcast design's view switches: tabs beside a panel's title, underlined in red, rather than
// chips in the panel. Panels show their own switches where these return nothing (the F1 design, a
// driver's drawer, outside a panel).

import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { usePanelHead } from './Panel';

/**
 * The header of the panel around, where the design puts a panel's switches and controls beside its
 * title (Broadcast); null otherwise.
 */
export function useHeadSlot(): HTMLElement | null {
  const head = usePanelHead();
  return useSettings((s) => isNewDesign(s.design)) ? head : null;
}

export function HeadTabs<T extends string>({
  label,
  items,
  value,
  onChange,
  testId,
}: {
  label: string;
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  testId?: (value: T) => string;
}) {
  return (
    <div role="tablist" aria-label={label} className="head-tabs flex gap-4 self-stretch">
      {items.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === value}
          data-testid={testId?.(id)}
          onClick={() => onChange(id)}
          className={`relative text-[0.8125rem] font-semibold whitespace-nowrap ${
            id === value ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** The team's colour as a short bar before a driver, in the Broadcast design. */
export function TeamBar({ color, className = 'h-4' }: { color?: string; className?: string }) {
  const on = useSettings((s) => isNewDesign(s.design));
  if (!on) return null;
  return (
    <span
      aria-hidden
      data-testid="team-bar"
      className={`team-bar w-1 shrink-0 rounded-sm ${className}`}
      style={{ background: color ?? 'var(--ink-3)' }}
    />
  );
}
