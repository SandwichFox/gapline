// What a page is about, under the site header: its title as a big heading with its controls, as
// formula1.com's pages have them; or (`bar`) the live session's strip across the page.

import type { ReactNode } from 'react';

export function TopBar({
  title,
  subtitle,
  children,
  className = '',
  testId,
  bar = false,
}: {
  /** The page's heading; the session strip brings its own. */
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
  testId?: string;
  /** A strip across the page under the site header (the session's). */
  bar?: boolean;
}) {
  const content = (
    <>
      {title !== undefined ? (
        <div className="min-w-0">
          <h1 className="text-3xl leading-none md:text-[2.5rem]">{title}</h1>
          {subtitle ? <p className="mt-2 text-sm text-ink-2">{subtitle}</p> : null}
        </div>
      ) : null}
      {children}
    </>
  );
  if (bar)
    return (
      <header data-testid={testId ?? 'top-bar'} className={`session-bar z-20 ${className}`}>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-3 py-3 md:px-5">{content}</div>
      </header>
    );
  return (
    <header
      data-testid={testId ?? 'top-bar'}
      className={`flex flex-wrap items-end gap-x-6 gap-y-3 pb-2 ${className}`}
    >
      {content}
    </header>
  );
}

/** A hairline between the groups of a bar, from the width where they share a line. */
export function BarDivider({ from = 'md', className = '' }: { from?: 'md' | 'lg'; className?: string }) {
  return (
    <span
      aria-hidden
      className={`bar-divider hidden w-px self-stretch bg-line ${from === 'md' ? 'md:block' : 'lg:block'} ${className}`}
    />
  );
}
