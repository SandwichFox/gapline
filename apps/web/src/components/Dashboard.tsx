import type { ReactNode } from 'react';
import { usePlayerFocus } from '../lib/game';
import { DashboardGrid } from './DashboardGrid';
import { DriverDrawer } from './DriverDrawer';
import { LayoutToolbar } from './LayoutToolbar';
import { SessionHeader } from './SessionHeader';

/** The panels shared by live and replay views, in a configurable grid, under the session's bar. */
export function Dashboard({
  headerRight,
  player,
  footer,
  body,
}: {
  headerRight?: ReactNode;
  /** The replay player, as the bar's second line. */
  player?: ReactNode;
  footer?: ReactNode;
  /** Shown instead of the panels (e.g. while waiting for the game). */
  body?: ReactNode;
}) {
  usePlayerFocus();
  return (
    <div className="flex flex-col gap-3 p-3 md:gap-4 md:p-5">
      <SessionHeader
        below={player}
        right={
          <>
            {headerRight}
            <LayoutToolbar />
          </>
        }
      />
      {footer}
      {body ?? <DashboardGrid />}
      <DriverDrawer />
    </div>
  );
}
