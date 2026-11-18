// The top of a page in the new design, as on the start, results and replays pages: a card in
// racing red with wide stripes, a line of badges over the big title, a line under it, its actions
// as white pills, and room on the right for a figure or a circuit's outline. A page's own heading
// (`page`) is plain in the Broadcast design: the title over a line, as the other pages have it.

import type { CSSProperties, ReactNode } from 'react';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { CircuitOutline } from '../map/CircuitOutline';

export function Hero({
  eyebrow,
  title,
  subtitle,
  actions,
  aside,
  outline,
  children,
  as: Heading = 'h1',
  testId,
  page = false,
}: {
  /** Over the title: a round badge, a flag, a date… */
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** White pills under the title (PillLink with `light`, HeroButton). */
  actions?: ReactNode;
  /** On the right from the width where it fits: a figure, a select. */
  aside?: ReactNode;
  /** A circuit's shape, faint behind the right side. */
  outline?: [number, number][];
  /** Under it all, across the card: tiles, sessions. */
  children?: ReactNode;
  as?: 'h1' | 'h2';
  testId?: string;
  /** The page's own heading rather than a card on it (plain in the Broadcast design). */
  page?: boolean;
}) {
  const plain = useSettings((s) => isNewDesign(s.design)) && page;
  if (plain)
    return (
      <>
        <header
          data-testid={testId}
          className="page-top hero-plain flex flex-wrap items-end gap-x-6 gap-y-3 pb-2"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {eyebrow ? (
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-2">
                {eyebrow}
              </div>
            ) : null}
            <Heading className="text-3xl leading-none md:text-[2.5rem]">{title}</Heading>
            {subtitle ? <div className="text-sm text-ink-2">{subtitle}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
          {aside ? <div className="min-w-0 shrink-0">{aside}</div> : null}
        </header>
        {children}
      </>
    );
  return (
    <section
      className="podium-card accent-hero relative overflow-hidden rounded-panel p-5 md:p-6"
      style={{ '--team': 'var(--accent)' } as CSSProperties}
      data-testid={testId}
    >
      {outline?.length ? (
        <CircuitOutline
          points={outline}
          className="absolute top-1/2 right-6 size-36 -translate-y-1/2 text-white opacity-20 max-sm:hidden"
        />
      ) : null}
      <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {eyebrow ? (
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white/85">
              {eyebrow}
            </div>
          ) : null}
          <Heading className="font-display text-3xl leading-none font-extrabold md:text-4xl">{title}</Heading>
          {subtitle ? <div className="text-white/85">{subtitle}</div> : null}
          {actions ? <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        {aside ? <div className="relative min-w-0 shrink-0">{aside}</div> : null}
      </div>
      {children ? <div className="relative mt-5">{children}</div> : null}
    </section>
  );
}

/** A badge in the eyebrow: white outline, the display type (a solid tag in the Broadcast design). */
export function HeroBadge({ children }: { children: ReactNode }) {
  return (
    <span className="hero-badge rounded border border-white/60 px-1.5 font-display text-xs leading-5 text-white">
      {children}
    </span>
  );
}

/** A flag in the eyebrow. */
export function HeroFlag({ src }: { src?: string }) {
  return src ? (
    <img src={src} alt="" className="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/20" />
  ) : null;
}

/** A small tile on the hero, as the start page's sessions: a label over a value. */
export function HeroTile({
  label,
  children,
  active,
  testId,
}: {
  label: ReactNode;
  children: ReactNode;
  active?: boolean;
  testId?: string;
}) {
  return (
    <div
      className={`min-w-0 rounded-lg border px-3 py-2 text-sm ${active ? 'border-white bg-white/20' : 'border-white/15 bg-black/20'}`}
      data-testid={testId}
    >
      <div className="truncate text-xs text-white/75">{label}</div>
      <div className="truncate font-semibold">{children}</div>
    </div>
  );
}
