import type { ReactNode } from 'react';
import { usePlayerFocus } from '../../lib/data/game';
import { RaceControlNotifications } from './RaceControlNotifications';
import { DashboardGrid } from './DashboardGrid';
import { DriverDrawer } from './DriverDrawer';
import { LayoutToolbar } from './LayoutToolbar';
import { SessionHeader } from './SessionHeader';

/** The panels shared by live and replay views, in a configurable grid, under the session's bar. */
export function Dashboard({
  headerAside,
  headerRight,
  player,
  footer,
  body,
}: {
  /** The data source: at the end of the strip's first line in the Broadcast design. */
  headerAside?: ReactNode;
  headerRight?: ReactNode;
  /** The replay player, as the bar's second line. */
  player?: ReactNode;
  footer?: ReactNode;
  /** Shown instead of the panels (e.g. while waiting for the game). */
  body?: ReactNode;
}) {
  usePlayerFocus();
  // The session's strip runs across the page under the site header; the panels below it.
  return (
    <>
      <RaceControlNotifications />
      <SessionHeader
        aside={headerAside}
        below={player}
        right={
          <>
            {headerRight}
            <LayoutToolbar />
          </>
        }
      />
      <div className="flex flex-col gap-3 p-3 md:gap-4 md:p-5">
        {footer}
        {body ?? <DashboardGrid />}
        <DriverDrawer />
      </div>
    </>
  );
}
