// The player's progress in the F1 25 game: the recorded game sessions of a track side by side, so
// the best laps, the ideal lap and the consistency can be followed from session to session.

import {
  formatLapTime,
  tracksOf,
  type GameSessionSummary,
  type GameSetup,
  type GameTrackProgress,
  type SessionKind,
} from '@gapline/core';
import { Play } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link, useSearchParams } from 'react-router';
import { Card } from '../components/ui/Card';
import { Hero, HeroBadge, HeroTile } from '../components/ui/Hero';
import { LineChart, type Series } from '../components/charts/LineChart';
import { Chip } from '../components/ui/Panel';
import { PillSelect } from '../components/ui/PillSelect';
import { formatDate } from '../lib/ui/format';
import { useGameProgress } from '../lib/data/game';
import { isNewDesign } from '../lib/ui/designs';
import { useSettings } from '../lib/ui/settings';

const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

export function GameProgress() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const progress = useGameProgress();
  const tracks = useMemo(() => tracksOf(progress.data?.sessions ?? []), [progress.data]);
  const track = tracks.find((x) => x.key === params.get('track')) ?? tracks[0];
  const kind = params.get('kind') as SessionKind | null;
  const pending = progress.data?.pending ?? 0;

  const select =
    tracks.length > 1 && track ? (
      <PillSelect
        aria-label={t('gameProgress.track')}
        value={track.key}
        onChange={(e) => setParams({ track: e.target.value })}
        selectClassName="text-sm"
      >
        {tracks.map((x) => (
          <option key={x.key} value={x.key}>
            {x.name} · {t('gameProgress.sessionCount', { count: x.sessions.length })}
          </option>
        ))}
      </PillSelect>
    ) : null;

  return (
    <div className="page flex flex-col gap-6" data-testid="game-progress">
      {progress.isLoading ? (
        <p className="text-ink-3">{t('common.loading')}</p>
      ) : progress.error ? (
        <p className="text-s-critical">{t('common.error', { message: progress.error.message })}</p>
      ) : !track ? (
        <Hero
          page
          eyebrow={<HeroBadge>F1 25</HeroBadge>}
          title={t('gameProgress.title')}
          subtitle={
            <span data-testid="game-progress-empty">
              {pending ? t('gameProgress.reading', { count: pending }) : t('gameProgress.empty')}
            </span>
          }
        />
      ) : (
        <TrackProgress
          track={track}
          kind={kind}
          pending={pending}
          select={select}
          onKind={(k) => setParams({ track: track.key, ...(k ? { kind: k } : {}) })}
        />
      )}
    </div>
  );
}

const withTime = (s: GameSessionSummary) => s.bestMs !== undefined;

function TrackProgress({
  track,
  kind,
  pending,
  select,
  onKind,
}: {
  track: GameTrackProgress;
  kind: SessionKind | null;
  /** Recorded sessions still being read. */
  pending: number;
  /** The menu of tracks, where there are several. */
  select: ReactNode;
  onKind: (kind: SessionKind | undefined) => void;
}) {
  const { t } = useTranslation();
  // The Broadcast design heads the page as the others, the track in a card under it.
  const headed = useSettings((s) => isNewDesign(s.design));
  const kinds = [...new Set(track.sessions.map((s) => s.kind))];
  const shown = track.sessions.filter((s) => !kind || s.kind === kind);
  const timed = shown.filter(withTime);
  const personalBest = timed.reduce<GameSessionSummary | undefined>(
    (b, s) => (!b || s.bestMs! < b.bestMs! ? s : b),
    undefined,
  );
  const laps = shown.reduce((n, s) => n + s.laps, 0);
  const first = timed[0];
  const last = timed.at(-1);
  const gain = first && last && first !== last ? first.bestMs! - last.bestMs! : undefined;

  const dateOf = (s: GameSessionSummary) => formatDate(s.start, SHORT);
  // The x axis counts sessions; its ticks tell the date of the session at that number.
  const series: Series[] = [
    {
      id: 'median',
      label: t('gameProgress.median'),
      color: 'var(--ink-3)',
      muted: true,
      points: shown.flatMap((s, i) => (s.medianMs === undefined ? [] : [{ x: i + 1, y: s.medianMs }])),
    },
    {
      id: 'ideal',
      label: t('gameProgress.ideal'),
      color: 'var(--ink-2)',
      dashed: true,
      points: shown.flatMap((s, i) => (s.idealMs === undefined ? [] : [{ x: i + 1, y: s.idealMs }])),
    },
    {
      id: 'best',
      label: t('gameProgress.best'),
      color: 'var(--accent)',
      points: shown.flatMap((s, i) => (s.bestMs === undefined ? [] : [{ x: i + 1, y: s.bestMs }])),
    },
  ];

  return (
    <>
      {headed ? <Hero page eyebrow={<HeroBadge>F1 25</HeroBadge>} title={t('gameProgress.title')} /> : null}
      <Hero
        eyebrow={
          headed ? undefined : (
            <>
              <HeroBadge>F1 25</HeroBadge>
              <span>{t('gameProgress.title')}</span>
            </>
          )
        }
        title={track.name}
        subtitle={track.circuit}
        actions={select}
        aside={
          <div className="lg:text-right" data-testid="game-progress-pb">
            <div className="font-wide text-[0.6875rem] font-semibold tracking-wide text-white/75 uppercase">
              {t('gameProgress.personalBest')}
            </div>
            <div className="mt-1 font-display text-4xl leading-none font-extrabold tabular md:text-5xl">
              {personalBest ? formatLapTime(personalBest.bestMs!, 3) : '–'}
            </div>
            {personalBest ? (
              <div className="mt-1.5 text-sm text-white/85">
                {dateOf(personalBest)} · {sessionLabel(t, personalBest)}
              </div>
            ) : null}
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="game-progress-tiles">
          <HeroTile label={t('gameProgress.sessions')}>{shown.length}</HeroTile>
          <HeroTile label={t('gameProgress.laps')}>{laps}</HeroTile>
          {gain !== undefined ? (
            <HeroTile label={`${t('gameProgress.improvement')} · ${t('gameProgress.sinceFirst')}`}>
              {`${gain > 0 ? '−' : '+'}${(Math.abs(gain) / 1000).toFixed(3)} s`}
            </HeroTile>
          ) : null}
          {last ? <HeroTile label={t('gameProgress.date')}>{formatDate(last.start)}</HeroTile> : null}
        </div>
      </Hero>
      {pending ? (
        <p className="text-sm text-ink-3" data-testid="game-progress-pending">
          {t('gameProgress.reading', { count: pending })}
        </p>
      ) : null}

      {kinds.length > 1 ? (
        <div className="flex flex-wrap gap-1.5" data-testid="game-progress-kinds">
          <Chip active={!kind} onClick={() => onKind(undefined)}>
            {t('gameProgress.allKinds')}
          </Chip>
          {kinds.map((k) => (
            <Chip key={k} active={kind === k} onClick={() => onKind(k)}>
              {t(`push.sessionKind.${k}`)}
            </Chip>
          ))}
        </div>
      ) : null}

      <Card title={t('gameProgress.chart')} note={t('gameProgress.chartNote')}>
        {timed.length >= 2 ? (
          <LineChart
            series={series}
            testId="game-progress-chart"
            ariaLabel={t('gameProgress.chart')}
            yFormat={(v) => formatLapTime(v, 1)}
            xFormat={(v) => (Number.isInteger(v) && shown[v - 1] ? dateOf(shown[v - 1]!) : '')}
            xDomain={[1, Math.max(2, shown.length)]}
            invertY
          />
        ) : (
          <p className="text-sm text-ink-3">{t('gameProgress.needTwo')}</p>
        )}
      </Card>

      <SetupCard sessions={shown} />

      <Card title={t('gameProgress.table')}>
        <div className="overflow-x-auto">
          <table className="f1-table w-full text-sm tabular" data-testid="game-progress-table">
            <thead>
              <tr className="text-left">
                <th className="pr-3">{t('gameProgress.date')}</th>
                <th className="pr-3">{t('gameProgress.session')}</th>
                <th className="pr-3">{t('gameProgress.best')}</th>
                <th className="pr-3">{t('gameProgress.ideal')}</th>
                <th className="pr-3">{t('gameProgress.median')}</th>
                <th className="pr-3">{t('gameProgress.cleanLaps')}</th>
                <th>{t('gameProgress.tyre')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...shown].reverse().map((s) => (
                <tr key={s.id} className="hover:bg-surface-2/60" data-testid="game-progress-row">
                  <td className="pr-3">{formatDate(s.start)}</td>
                  <td className="pr-3 font-semibold">{sessionLabel(t, s)}</td>
                  <td className="pr-3 font-display font-bold">
                    {s.bestMs === undefined ? '–' : formatLapTime(s.bestMs, 3)}
                    {s === personalBest ? (
                      <span className="ml-1 text-accent" title={t('gameProgress.personalBest')}>
                        ★
                      </span>
                    ) : null}
                  </td>
                  <td className="pr-3">{s.idealMs === undefined ? '–' : formatLapTime(s.idealMs, 3)}</td>
                  <td className="pr-3">
                    {s.medianMs === undefined ? '–' : formatLapTime(s.medianMs, 3)}
                    {s.stdevMs !== undefined ? (
                      <span className="ml-1 text-xs text-ink-3">±{(s.stdevMs / 1000).toFixed(2)}</span>
                    ) : null}
                  </td>
                  <td className="pr-3">
                    {s.clean}/{s.laps}
                  </td>
                  <td className="pr-3">
                    {s.bestCompound
                      ? t(`tyre.${s.bestCompound.toLowerCase()}`, { defaultValue: s.bestCompound })
                      : '–'}
                  </td>
                  <td className="text-right">
                    <Link
                      className="inline-flex items-center gap-1 rounded-full border-2 border-ink-1 px-3 py-0.5 text-xs font-bold hover:bg-ink-1 hover:text-page"
                      to={`/replays/${encodeURIComponent(s.id)}`}
                    >
                      <Play size={12} /> {t('gameProgress.replay')}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function sessionLabel(t: TFunction, s: GameSessionSummary): string {
  return t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName });
}

const pair = (v: readonly number[]) => v.join(' / ');

/** The rows of the setup comparison: a label and the setup's value as text. */
const SETUP_ROWS: { key: string; value: (s: GameSetup) => string }[] = [
  { key: 'wings', value: (s) => pair([s.FrontWing, s.RearWing]) },
  { key: 'diff', value: (s) => pair([s.DiffOn, s.DiffOff]) },
  { key: 'camber', value: (s) => pair(s.Camber) },
  { key: 'toe', value: (s) => pair(s.Toe) },
  { key: 'suspension', value: (s) => pair(s.Suspension) },
  { key: 'antiRollBar', value: (s) => pair(s.AntiRollBar) },
  { key: 'rideHeight', value: (s) => pair(s.RideHeight) },
  { key: 'brakes', value: (s) => pair([s.BrakePressure, s.BrakeBias]) },
  { key: 'engineBraking', value: (s) => String(s.EngineBraking) },
  {
    key: 'tyrePressure',
    value: (s) =>
      `${pair([s.TyrePressure[2], s.TyrePressure[3]])} · ${pair([s.TyrePressure[0], s.TyrePressure[1]])}`,
  },
  { key: 'ballast', value: (s) => String(s.Ballast) },
  { key: 'fuel', value: (s) => String(s.Fuel) },
];

const SETUP_SESSIONS = 6;

/** The setups of the latest sessions side by side; a value that differs from the session before is marked. */
function SetupCard({ sessions }: { sessions: GameSessionSummary[] }) {
  const { t } = useTranslation();
  const withSetup = sessions.filter((s) => s.setup);
  // Newest first, the last few.
  const cols = withSetup.slice(-SETUP_SESSIONS).reverse();
  return (
    <Card title={t('gameProgress.setups')} note={cols.length ? t('gameProgress.setupsNote') : undefined}>
      {cols.length === 0 ? (
        <p className="text-sm text-ink-3" data-testid="game-setup-none">
          {t('gameProgress.setupsNone')}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="f1-table w-full text-sm tabular" data-testid="game-setup-table">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="py-1.5 pr-3 font-medium" />
                {cols.map((s) => (
                  <th key={s.id} className="pr-3 font-medium whitespace-nowrap">
                    <Link className="hover:underline" to={`/replays/${encodeURIComponent(s.id)}`}>
                      {formatDate(s.start, SHORT)} · {sessionLabel(t, s)}
                    </Link>
                  </th>
                ))}
              </tr>
              <tr className="border-t border-line">
                <th className="py-1.5 pr-3 text-left font-medium">{t('gameProgress.best')}</th>
                {cols.map((s) => (
                  <td key={s.id} className="pr-3 whitespace-nowrap">
                    {s.bestMs === undefined ? '–' : formatLapTime(s.bestMs, 3)}
                  </td>
                ))}
              </tr>
            </thead>
            <tbody>
              {SETUP_ROWS.map((row) => (
                <tr key={row.key} className="border-t border-line" data-testid="game-setup-row">
                  <th className="py-1.5 pr-3 text-left font-normal text-ink-2">
                    {t(`gameProgress.setup.${row.key}`)}
                  </th>
                  {cols.map((s, i) => {
                    const value = row.value(s.setup!);
                    const older = cols[i + 1]?.setup;
                    const changed = older ? row.value(older) !== value : false;
                    return (
                      <td
                        key={s.id}
                        className={`pr-3 whitespace-nowrap ${changed ? 'font-semibold text-accent' : ''}`}
                        data-changed={changed || undefined}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
