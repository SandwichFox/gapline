import {
  formatClock,
  selectHeader,
  selectRemaining,
  selectSessionEnd,
  selectWeather,
  weatherCondition,
} from '@f1dash/core';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveWeather } from '../lib/api';
import { formatTemp, formatTimeOfDay } from '../lib/format';
import { usePlaybackNow } from '../lib/hooks';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import { TrackStatusPill } from './TrackStatusPill';
import { WeatherIcon } from './WeatherIcon';

export function SessionHeader({ right }: { right?: ReactNode }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const mode = useSession((s) => s.mode);
  const tempUnit = useSettings((s) => s.tempUnit);
  const timeZone = useSettings((s) => s.timeZone);
  const now = usePlaybackNow(500);
  const h = useMemo(() => selectHeader(state), [state]);
  const weather = useMemo(() => selectWeather(state), [state]);
  const remaining = selectRemaining(state, now);
  const end = selectSessionEnd(state, now);
  // Live, the sky from the forecast service next to the temperatures.
  const sky = useLiveWeather(mode === 'live').data?.current;
  const condition = weather?.rainfall ? 'rain' : weatherCondition(sky?.code);

  return (
    <header
      data-testid="session-header"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 glass relative z-20 rounded-panel border border-line bg-surface-1 px-3 py-2.5 md:px-4"
    >
      <div className="min-w-0 max-md:w-full">
        <div className="flex items-center gap-2">
          {mode === 'live' ? (
            <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-white uppercase">
              <span className="size-1.5 animate-pulse rounded-full bg-white" />
              {t('header.live')}
            </span>
          ) : mode === 'replay' ? (
            <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-ink-2 uppercase">
              {t('header.replay')}
            </span>
          ) : null}
          <h1 className="truncate text-base font-semibold">{h.meeting ?? t('header.noSession')}</h1>
        </div>
        <p className="truncate text-xs text-ink-2">
          {[h.session, h.circuit, h.country].filter(Boolean).join(' · ')}
        </p>
      </div>

      {/* On a phone the values share one row that scrolls sideways; wider, they flow in the header. */}
      <div className="scroll-thin flex w-full items-center gap-x-4 overflow-x-auto md:contents">
        <TrackStatusPill code={h.trackStatus} />

        <Stat label={h.qualiPart ? t('header.part') : t('header.lap')}>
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

        <Stat label={t('header.remaining')}>
          <span data-testid="session-clock">{remaining !== undefined ? formatClock(remaining) : '–'}</span>
        </Stat>

        {end ? (
          <Stat label={t('header.endsAt')}>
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

        {weather ? (
          <Stat label={t('header.trackAir')}>
            <span className="inline-flex items-center gap-1.5">
              {mode === 'live' ? <WeatherIcon condition={condition} size={14} /> : null}
              <span>
                {formatTemp(weather.trackTemp, tempUnit)} <span className="text-ink-3">/</span>{' '}
                {formatTemp(weather.airTemp, tempUnit)}
              </span>
              {weather.rainfall ? <span className="text-t-pit">{t('weather.rain')}</span> : null}
            </span>
          </Stat>
        ) : null}
      </div>

      <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 max-md:border-t max-md:border-line max-md:pt-2 md:ml-auto md:w-auto">
        {right}
      </div>
    </header>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="shrink-0 leading-tight whitespace-nowrap">
      <div className="text-[0.625rem] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="text-sm font-semibold tabular">{children}</div>
    </div>
  );
}
