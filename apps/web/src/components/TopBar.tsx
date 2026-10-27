// The one bar at the top of every page: the logo with the connection state, then what the page is
// about (its title, or the session) and its controls. The pages themselves are in the tab bar at
// the bottom (AppShell).

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLens } from '../lib/lens';
import { useSession } from '../lib/store';
import { useLensOn } from '../lib/use-appearance';

export function TopBar({
  title,
  subtitle,
  children,
  className = '',
  testId,
}: {
  /** The page's heading; the session header brings its own. */
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
  testId?: string;
}) {
  const lens = useLens<HTMLElement>(useLensOn(), 12);
  return (
    <header
      ref={lens}
      data-testid={testId ?? 'top-bar'}
      className={`top-bar glass lens relative z-20 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border border-line bg-surface-1 py-2.5 pr-4 pl-2.5 ${className}`}
    >
      <Brand />
      {title !== undefined ? (
        <>
          <BarDivider />
          <div className="min-w-0">
            <h1 className="truncate text-lg leading-tight font-semibold">{title}</h1>
            {subtitle ? <p className="truncate text-xs text-ink-2">{subtitle}</p> : null}
          </div>
        </>
      ) : null}
      {children}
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

function Brand() {
  const { t } = useTranslation();
  const connection = useSession((s) => s.connection);
  const label = `F1 Dash · ${t(`connection.${connection}`)}`;
  return (
    <Link
      to="/home"
      title={label}
      aria-label={label}
      className="brand flex h-10 shrink-0 items-center gap-2 rounded-full px-3"
    >
      <img src="/favicon.svg" alt="" className="size-5" />
      <span
        data-testid="connection"
        data-state={connection}
        className={`size-2 rounded-full ${
          connection === 'open' ? 'bg-s-good' : connection === 'connecting' ? 'bg-s-warning' : 'bg-ink-3'
        }`}
      />
    </Link>
  );
}
