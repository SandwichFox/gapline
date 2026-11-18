import {
  formatClock,
  selectHeader,
  selectRemaining,
  selectSessionEnd,
  selectWeather,
  weatherCondition,
} from '@gapline/core';
import { ChevronRight } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveWeather } from '../../lib/data/api';
import { formatTemp, formatTimeOfDay } from '../../lib/ui/format';
import { useIsGame } from '../../lib/data/game';
import { usePlaybackNow } from '../../lib/session/hooks';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { selectSessionEnded, useSession } from '../../lib/session/store';
import { BarDivider, TopBar } from '../ui/TopBar';
import { TrackStatusPill } from '../ui/TrackStatusPill';
import { WeatherIcon } from '../ui/WeatherIcon';

/**
 * The session in the bar at the top: what it is, its numbers and the dashboard's tools on one line
 * where there is room, and below them what `below` brings (the replay player). The Broadcast design
 * makes it a compact strip: the session and its numbers on the first line, the tools on a second.
 */
export function SessionHeader({
  right,
  below,
  aside,
}: {
  right?: ReactNode;
  below?: ReactNode;
  /** Ends the first line of the Broadcast strip (the data source); leads the tools otherwise. */
  aside?: ReactNode;
}) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const mode = useSession((s) => s.mode);
  // A finished session on Live is no longer live, and its track status no longer says anything.
  const ended = useSession((s) => s.mode === 'live' && selectSessionEnded(s));
  const tempUnit = useSettings((s) => s.tempUnit);
  const strip = useSettings((s) => isNewDesign(s.design));
  // Studio: the lap and the time left as a line of progress under the session's name.
  const studio = useSettings((s) => s.design === 'studio');
  const timeZone = useSettings((s) => s.timeZone);
  const now = usePlaybackNow(500);
  const h = useMemo(() => selectHeader(state), [state]);
  const weather = useMemo(() => selectWeather(state), [state]);
  const remaining = selectRemaining(state, now);
  const end = selectSessionEnd(state, now);
  const game = state.topics.SessionInfo?.Game;
  // Live, the sky from the forecast service next to the temperatures (not in the game's world).
  const isGame = useIsGame();
  const sky = useLiveWeather(mode === 'live' && !isGame).data?.current;
  const condition = weather?.rainfall ? 'rain' : weatherCondition(sky?.code);
  const badge =
    mode === 'live' && ended ? (
      <span
        data-testid="ended-badge"
        className="rounded bg-surface-3 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-ink-2 uppercase"
      >
        {t('header.ended')}
      </span>
    ) : mode === 'live' ? (
      <span className="session-badge inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-white uppercase">
        <span className="live-dot size-1.5 animate-pulse rounded-full bg-white" />
        {t('header.live')}
      </span>
    ) : mode === 'replay' ? (
      <span className="session-badge rounded bg-surface-3 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-ink-2 uppercase">
        {t('header.replay')}
      </span>
    ) : null;

  return (
    <TopBar testId="session-header" bar className={strip ? 'session-strip' : ''}>
      {strip ? (
        <div className="broadcast-mobile-session flex w-full flex-col gap-1 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            {badge}
            <span className="mobile-lap truncate text-xs font-semibold text-ink-2">
              {h.qualiPart
                ? `${t('header.part')} Q${h.qualiPart}`
                : `${t('header.lap')} ${h.lap ?? '–'}${h.totalLaps ? ` / ${h.totalLaps}` : ''}`}
            </span>
            {remaining !== undefined ? (
              <span className="mobile-lap text-xs font-semibold text-ink-2 tabular">
                · {formatClock(remaining)}
              </span>
            ) : null}
            {aside ? <div className="ml-auto shrink-0">{aside}</div> : null}
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="truncate text-xl leading-none">{h.meeting ?? t('header.noSession')}</h1>
            <ChevronRight size={17} className="shrink-0 text-ink-3" aria-hidden />
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-xs text-ink-2">
              {[h.session, h.circuit].filter(Boolean).join(' · ')}
            </p>
            {ended ? null : <TrackStatusPill code={h.trackStatus} />}
          </div>
        </div>
      ) : null}

      <div
        className={`min-w-0 max-md:flex-1 ${strip ? 'max-lg:hidden lg:flex lg:items-baseline lg:gap-3' : ''}`}
      >
        <div className="flex items-center gap-2">
          {badge}
          <h1 className="truncate leading-tight">{h.meeting ?? t('header.noSession')}</h1>
          {game ? (
            <span
              data-testid="game-badge"
              title={t('game.badgeTitle')}
              className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-ink-2"
            >
              {game.Title}
            </span>
          ) : null}
        </div>
        {/* Its line kept while the session is still unknown, so the bar doesn't grow when it comes. */}
        <p className={`min-h-4 truncate text-xs text-ink-2 ${strip ? 'lg:min-h-0' : ''}`}>
          {[h.session, h.circuit, h.country].filter(Boolean).join(' · ')}
        </p>
      </div>

      {/* The numbers fill the rest of the line, scrolling sideways when they don't fit; on narrower
          screens they get a line of their own. */}
      <BarDivider from="lg" />
      <div
        className={`bar-scroll scroll-thin flex items-center gap-x-5 overflow-x-auto max-lg:order-1 max-lg:w-full lg:min-w-0 lg:flex-1 ${
          strip ? 'max-lg:hidden' : ''
        }`}
      >
        {ended ? null : <TrackStatusPill code={h.trackStatus} />}

        <Stat label={h.qualiPart ? t('header.part') : t('header.lap')} kind="lap">
          {h.qualiPart ? (
            `Q${h.qualiPart}`
          ) : h.lap !== undefined ? (
            <span data-testid="lap-counter">
              {h.lap}
              {h.totalLaps ? <span className="text-ink-3"> / {h.totalLaps}</span> : null}
            </span>
          ) : (
            '–'
          )}
        </Stat>

        <Stat label={t('header.remaining')} kind="remaining">
          <span data-testid="session-clock">{remaining !== undefined ? formatClock(remaining) : '–'}</span>
        </Stat>

        {end ? (
          <Stat label={t('header.endsAt')} kind="ends">
            {/* Estimates (timetable, race distance) are marked with a tilde. */}
            <span data-testid="session-end" title={t(`header.endsAtTitle.${end.kind}`)}>
              {end.kind === 'clock' ? '' : '~'}
              {formatTimeOfDay(end.t, timeZone, h.gmtOffset, false)}
            </span>
          </Stat>
        ) : null}

        {h.sessionStatus && h.sessionStatus !== 'Started' ? (
          <Stat label={t('header.status')}>
            <span className={h.sessionStatus === 'Aborted' ? 'text-s-critical' : ''}>
              {t(`sessionStatus.${h.sessionStatus}`, { defaultValue: h.sessionStatus })}
            </span>
          </Stat>
        ) : null}

        {weather && studio ? (
          // Studio has the temperatures in one capsule beside the track's status.
          <span className="temps-pill inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-semibold whitespace-nowrap tabular">
            {mode === 'live' && !game ? <WeatherIcon condition={condition} size={13} /> : null}
            {t('weather.track')} {formatTemp(weather.trackTemp, tempUnit)}
            <span className="text-ink-3">·</span>
            {t('weather.air')} {formatTemp(weather.airTemp, tempUnit)}
            {weather.rainfall ? <span className="text-t-pit">{t('weather.rain')}</span> : null}
          </span>
        ) : weather && strip ? (
          // The strip has the room for the two temperatures as numbers of their own.
          <>
            <Stat label={t('weather.track')}>
              <span className="inline-flex items-center gap-1.5 align-top">
                {mode === 'live' && !game ? <WeatherIcon condition={condition} size={14} /> : null}
                {formatTemp(weather.trackTemp, tempUnit)}
              </span>
            </Stat>
            <Stat label={t('weather.air')}>
              {formatTemp(weather.airTemp, tempUnit)}
              {weather.rainfall ? <span className="ml-1.5 text-t-pit">{t('weather.rain')}</span> : null}
            </Stat>
          </>
        ) : weather ? (
          <Stat label={t('header.trackAir')}>
            {/* On the line's top: on its baseline the icon would make the line taller. */}
            <span className="inline-flex items-center gap-1.5 align-top">
              {mode === 'live' && !game ? <WeatherIcon condition={condition} size={14} /> : null}
              <span>
                {formatTemp(weather.trackTemp, tempUnit)} <span className="text-ink-3">/</span>{' '}
                {formatTemp(weather.airTemp, tempUnit)}
              </span>
              {weather.rainfall ? <span className="text-t-pit">{t('weather.rain')}</span> : null}
            </span>
          </Stat>
        ) : null}
      </div>

      {studio ? (
        <div
          className="session-progress order-1 flex w-full items-center gap-3 text-sm whitespace-nowrap tabular"
          data-testid="session-progress"
        >
          <span className="shrink-0 font-semibold">
            {h.qualiPart ? (
              `${t('header.part')} Q${h.qualiPart}`
            ) : (
              <>
                {t('header.lap')} {h.lap ?? '–'}
                {h.totalLaps ? <span className="font-normal text-ink-3"> / {h.totalLaps}</span> : null}
              </>
            )}
          </span>
          {h.lap !== undefined && h.totalLaps ? (
            <span
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={h.totalLaps}
              aria-valuenow={Math.min(h.lap, h.totalLaps)}
              aria-label={t('header.lap')}
            >
              <span
                className="block h-full rounded-full bg-ink-1"
                style={{ width: `${(Math.min(h.lap, h.totalLaps) / h.totalLaps) * 100}%` }}
              />
            </span>
          ) : (
            <span className="flex-1" />
          )}
          <span className="shrink-0 text-ink-2">
            {remaining !== undefined ? `${t('header.remaining')} ${formatClock(remaining)}` : ''}
            {end ? (
              <span className="session-progress-ends">
                {` · ${t('header.endsAt')} ${end.kind === 'clock' ? '' : '~'}${formatTimeOfDay(end.t, timeZone, h.gmtOffset, false)}`}
              </span>
            ) : null}
          </span>
        </div>
      ) : null}
      {strip && aside ? (
        <div className="session-aside hidden shrink-0 items-center lg:ml-auto lg:flex">{aside}</div>
      ) : null}
      {strip ? null : <BarDivider className="md:ml-auto" />}
      <div
        data-testid="session-tools"
        className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 ${
          strip
            ? 'session-tools relative order-1 w-full border-t border-line pt-2'
            : 'max-md:order-1 max-md:w-full max-md:border-t max-md:border-line max-md:pt-2.5'
        }`}
      >
        {strip ? null : aside}
        {right}
      </div>
      <div className="session-player order-2 w-full empty:hidden">{below}</div>
    </TopBar>
  );
}

function Stat({ label, children, kind }: { label: string; children: ReactNode; kind?: string }) {
  return (
    <div className="stat shrink-0 leading-tight whitespace-nowrap" data-stat={kind}>
      <div className="text-[0.625rem] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="text-sm font-semibold tabular">{children}</div>
    </div>
  );
}
