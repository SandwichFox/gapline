import { formatClock, selectHeader, selectRemaining, selectWeather } from '@f1dash/core';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTemp } from '../lib/format';
import { usePlaybackNow } from '../lib/hooks';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import { TrackStatusPill } from './TrackStatusPill';

export function SessionHeader({ right }: { right?: ReactNode }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const mode = useSession((s) => s.mode);
  const delayMs = useSession((s) => s.clock.delayMs);
  const tempUnit = useSettings((s) => s.tempUnit);
  const now = usePlaybackNow(500);
  const h = useMemo(() => selectHeader(state), [state]);
  const weather = useMemo(() => selectWeather(state), [state]);
  const remaining = selectRemaining(state, now);

  return (
    <header
      data-testid="session-header"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-surface-1 px-4 py-2.5"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {mode === 'live' ? (
            <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
              <span className="size-1.5 animate-pulse rounded-full bg-white" />
              {t('header.live')}
            </span>
          ) : mode === 'replay' ? (
            <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-ink-2 uppercase">
              {t('header.replay')}
            </span>
          ) : null}
          <h1 className="truncate text-base font-semibold">{h.meeting ?? t('header.noSession')}</h1>
        </div>
        <p className="truncate text-xs text-ink-2">
          {[h.session, h.circuit, h.country].filter(Boolean).join(' · ')}
        </p>
      </div>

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

      {h.sessionStatus && h.sessionStatus !== 'Started' ? (
        <Stat label={t('header.status')}>
          <span className={h.sessionStatus === 'Aborted' ? 'text-s-critical' : ''}>
            {t(`sessionStatus.${h.sessionStatus}`, { defaultValue: h.sessionStatus })}
          </span>
        </Stat>
      ) : null}

      {weather ? (
        <Stat label={t('header.trackAir')}>
          {formatTemp(weather.trackTemp, tempUnit)} <span className="text-ink-3">/</span>{' '}
          {formatTemp(weather.airTemp, tempUnit)}
          {weather.rainfall ? <span className="ml-1 text-t-pit">{t('weather.rain')}</span> : null}
        </Stat>
      ) : null}

      <div className="ml-auto flex items-center gap-3">
        {mode === 'live' && delayMs >= 1000 ? (
          <span className="text-xs text-ink-2 tabular">
            {t('header.delay', { s: (delayMs / 1000).toFixed(1) })}
          </span>
        ) : null}
        {right}
      </div>
    </header>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="leading-tight">
      <div className="text-[10px] font-medium tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="text-sm font-semibold tabular">{children}</div>
    </div>
  );
}
