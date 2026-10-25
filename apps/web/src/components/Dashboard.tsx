import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Panel } from './Panel';
import { RaceControl } from './RaceControl';
import { SessionHeader } from './SessionHeader';
import { TeamRadio } from './TeamRadio';
import { TimingTower } from './TimingTower';
import { TyreStrategy } from './TyreStrategy';
import { Weather } from './Weather';

/** The panels shared by live and replay views. */
export function Dashboard({ headerRight, footer }: { headerRight?: ReactNode; footer?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 p-2">
      <SessionHeader right={headerRight} />
      {footer}
      <div className="grid gap-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title={t('panels.timing')} testId="panel-timing" className="xl:h-[740px]">
          <TimingTower />
        </Panel>
        <div className="grid gap-2 xl:h-[740px] xl:grid-rows-[minmax(0,1.3fr)_auto_minmax(0,1fr)]">
          <Panel
            title={t('panels.raceControl')}
            testId="panel-rc"
            className="h-[360px] xl:h-auto"
            bodyClassName="overflow-hidden"
          >
            <RaceControl />
          </Panel>
          <Panel title={t('panels.weather')} testId="panel-weather">
            <Weather />
          </Panel>
          <Panel
            title={t('panels.radio')}
            testId="panel-radio"
            className="h-[260px] xl:h-auto"
            bodyClassName="overflow-hidden"
          >
            <TeamRadio />
          </Panel>
        </div>
        <Panel title={t('panels.tyres')} testId="panel-tyres" className="xl:col-span-2">
          <TyreStrategy />
        </Panel>
      </div>
    </div>
  );
}
