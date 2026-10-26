import type { ReactNode } from 'react';
import { DashboardGrid } from './DashboardGrid';
import { DriverDrawer } from './DriverDrawer';
import { LayoutToolbar } from './LayoutToolbar';
import { SessionHeader } from './SessionHeader';

/** The panels shared by live and replay views, in a configurable grid. */
export function Dashboard({ headerRight, footer }: { headerRight?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 p-3 md:gap-4 md:p-5">
      <SessionHeader
        right={
          <>
            {headerRight}
            <LayoutToolbar />
          </>
        }
      />
      {footer}
      <DashboardGrid />
      <DriverDrawer />
    </div>
  );
}
