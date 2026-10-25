import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../lib/store';
import { Battles } from './Battles';
import { ChampionshipPrediction } from './ChampionshipPrediction';
import { Charts } from './Charts';
import { DriverDrawer } from './DriverDrawer';
import { HeadToHead } from './HeadToHead';
import { Panel } from './Panel';
import { PitStops } from './PitStops';
import { RaceControl } from './RaceControl';
import { SessionHeader } from './SessionHeader';
import { TeamRadio } from './TeamRadio';
import { Telemetry } from './Telemetry';
import { TimingTower } from './TimingTower';
import { TrackMap } from './TrackMap';
import { TyreStrategy } from './TyreStrategy';
import { Undercut } from './Undercut';
import { Weather } from './Weather';
import { WheelOfDoom } from './WheelOfDoom';

/** The panels shared by live and replay views. */
export function Dashboard({ headerRight, footer }: { headerRight?: ReactNode; footer?: ReactNode }) {
  const { t } = useTranslation();
  const hasPrediction = useSession((s) => Boolean(s.state.topics.ChampionshipPrediction));
  return (
    <div className="flex flex-col gap-2 p-2">
      <SessionHeader right={headerRight} />
      {footer}
      <div className="grid gap-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title={t('panels.timing')} testId="panel-timing" className="xl:h-[740px]">
          <TimingTower />
        </Panel>
        <div className="grid gap-2 xl:h-[740px] xl:grid-rows-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <Panel
            title={t('panels.map')}
            testId="panel-map"
            className="h-[360px] xl:h-auto"
            bodyClassName="overflow-hidden"
          >
            <TrackMap />
          </Panel>
          <Panel
            title={t('panels.raceControl')}
            testId="panel-rc"
            className="h-[360px] xl:h-auto"
            bodyClassName="overflow-hidden"
          >
            <RaceControl />
          </Panel>
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
        <Panel
          title={t('panels.charts')}
          testId="panel-charts"
          className="h-[380px]"
          bodyClassName="overflow-hidden"
        >
          <Charts />
        </Panel>
        <Panel title={t('panels.telemetry')} testId="panel-telemetry" className="h-[380px]">
          <Telemetry />
        </Panel>
        <div className="grid h-[380px] grid-rows-[auto_minmax(0,1fr)] gap-2">
          <Panel title={t('panels.weather')} testId="panel-weather">
            <Weather />
          </Panel>
          <Panel title={t('panels.radio')} testId="panel-radio" bodyClassName="overflow-hidden">
            <TeamRadio />
          </Panel>
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Panel
          title={t('panels.wheel')}
          testId="panel-wheel"
          className="h-[600px]"
          bodyClassName="overflow-hidden"
        >
          <WheelOfDoom />
        </Panel>
        <div className="grid h-[600px] grid-rows-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
          <Panel title={t('panels.undercut')} testId="panel-undercut">
            <Undercut />
          </Panel>
          <Panel title={t('panels.battles')} testId="panel-battles">
            <Battles />
          </Panel>
        </div>
        <Panel title={t('panels.h2h')} testId="panel-h2h" className="h-[600px]">
          <HeadToHead />
        </Panel>
      </div>
      <div className="grid gap-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title={t('panels.tyres')} testId="panel-tyres">
          <TyreStrategy />
        </Panel>
        <div className="grid gap-2">
          <Panel title={t('panels.pits')} testId="panel-pits" className="max-h-[420px]">
            <PitStops />
          </Panel>
          {hasPrediction ? (
            <Panel
              title={t('panels.championship')}
              testId="panel-championship"
              className="h-[360px]"
              bodyClassName="overflow-hidden"
            >
              <ChampionshipPrediction />
            </Panel>
          ) : null}
        </div>
      </div>
      <DriverDrawer />
    </div>
  );
}
