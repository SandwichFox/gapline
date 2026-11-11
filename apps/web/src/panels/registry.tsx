import type { ReactNode } from 'react';
import { StrategySandbox } from '../components/panels/StrategySandbox';
import { Battles } from '../components/panels/Battles';
import { CarStatus } from '../components/panels/CarStatus';
import { ChampionshipPrediction } from '../components/panels/ChampionshipPrediction';
import { Charts } from '../components/charts/Charts';
import { DriverPanel } from '../components/panels/DriverPanel';
import { HeadToHead } from '../components/panels/HeadToHead';
import { LapCompare } from '../components/panels/LapCompare';
import { LongRuns } from '../components/panels/LongRuns';
import { PitOpportunities } from '../components/panels/PitOpportunities';
import { PitStops } from '../components/panels/PitStops';
import { QualiProjection } from '../components/panels/QualiProjection';
import { RacePrediction } from '../components/panels/RacePrediction';
import { RaceControl } from '../components/panels/RaceControl';
import { StartingGrid } from '../components/panels/StartingGrid';
import { TeamRadio } from '../components/panels/TeamRadio';
import { Telemetry, TelemetryActions } from '../components/panels/Telemetry';
import { TimingTower } from '../components/panels/TimingTower';
import { TrackMap } from '../components/map/TrackMap';
import { TyreStrategy } from '../components/panels/TyreStrategy';
import { Undercut } from '../components/panels/Undercut';
import { WeatherRadar } from '../components/panels/WeatherRadar';
import { Weather } from '../components/panels/Weather';
import { WheelOfDoom } from '../components/panels/WheelOfDoom';
import type { PanelId } from '../lib/ui/layout';

export interface PanelDef {
  /** i18n key of the title. */
  title: string;
  render: () => ReactNode;
  actions?: () => ReactNode;
  /** Panels that manage their own scrolling. */
  fill?: boolean;
  minW?: number;
  minH?: number;
}

export const PANELS: Record<PanelId, PanelDef> = {
  timing: { title: 'panels.timing', render: () => <TimingTower />, minW: 4, minH: 8 },
  map: { title: 'panels.map', render: () => <TrackMap allow3d />, fill: true, minW: 3, minH: 6 },
  raceControl: { title: 'panels.raceControl', render: () => <RaceControl />, fill: true, minW: 3, minH: 5 },
  radar: { title: 'panels.radar', render: () => <WeatherRadar />, fill: true, minW: 3, minH: 10 },
  weather: { title: 'panels.weather', render: () => <Weather />, minW: 3, minH: 3 },
  radio: { title: 'panels.radio', render: () => <TeamRadio />, fill: true, minW: 2, minH: 4 },
  charts: { title: 'panels.charts', render: () => <Charts />, fill: true, minW: 3, minH: 7 },
  telemetry: {
    title: 'panels.telemetry',
    actions: () => <TelemetryActions />,
    render: () => <Telemetry />,
    minW: 3,
    minH: 6,
  },
  tyres: { title: 'panels.tyres', render: () => <TyreStrategy />, minW: 3, minH: 5 },
  pits: { title: 'panels.pits', render: () => <PitStops />, minW: 3, minH: 4 },
  wheel: { title: 'panels.wheel', render: () => <WheelOfDoom />, fill: true, minW: 3, minH: 10 },
  undercut: { title: 'panels.undercut', render: () => <Undercut />, minW: 3, minH: 6 },
  sandbox: { title: 'panels.sandbox', render: () => <StrategySandbox />, minW: 6, minH: 12 },
  battles: { title: 'panels.battles', render: () => <Battles />, minW: 2, minH: 4 },
  h2h: { title: 'panels.h2h', render: () => <HeadToHead />, minW: 3, minH: 8 },
  stopBoard: {
    title: 'panels.stopBoard',
    render: () => <PitOpportunities />,
    fill: true,
    minW: 3,
    minH: 6,
  },
  lapCompare: {
    title: 'panels.lapCompare',
    render: () => <LapCompare />,
    fill: true,
    minW: 6,
    minH: 12,
  },
  longRuns: { title: 'panels.longRuns', render: () => <LongRuns />, fill: true, minW: 4, minH: 8 },
  qualiProjection: {
    title: 'panels.qualiProjection',
    render: () => <QualiProjection />,
    fill: true,
    minW: 3,
    minH: 8,
  },
  championship: {
    title: 'panels.championship',
    render: () => <ChampionshipPrediction />,
    fill: true,
    minW: 2,
    minH: 5,
  },
  prediction: {
    title: 'panels.prediction',
    render: () => <RacePrediction />,
    fill: true,
    minW: 4,
    minH: 10,
  },
  driver: { title: 'panels.driver', render: () => <DriverPanel />, minW: 3, minH: 8 },
  grid: { title: 'panels.grid', render: () => <StartingGrid />, minW: 3, minH: 8 },
  carStatus: { title: 'panels.carStatus', render: () => <CarStatus />, minW: 3, minH: 8 },
};
