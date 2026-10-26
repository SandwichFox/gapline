// Analysis of any session on the server: lap times and telemetry, like f1cosmos' "Lap Records" and
// "Telemetry" pages. Sessions that aren't stored yet can be downloaded from here.

import type { CatalogEntry, CatalogMeeting } from '@f1dash/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useSearchParams } from 'react-router';
import { ApiError, prepareReplay, useCatalog, useReplayStatus, useSessionLaps } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { FidelityBadge } from '../Replays';
import { YearSelect } from '../Schedule';
import { LapTimes } from './LapTimes';
import { TelemetryAnalysis } from './TelemetryAnalysis';
import { SegIndicator } from '../../components/SegIndicator';
import { PillSelect } from '../../components/PillSelect';
import { TopBar } from '../../components/TopBar';

export function Analysis({ tab }: { tab: 'laps' | 'telemetry' }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('year')) || thisYear;
  const catalog = useCatalog(year);
  const sessions = (catalog.data?.meetings ?? []).flatMap((m) =>
    m.sessions.filter((s) => s.replayable).map((s) => ({ m, s })),
  );
  // Without a choice: the latest session stored here, else the latest that can be replayed.
  const fallback = [...sessions].reverse().find((x) => x.s.prepared) ?? sessions.at(-1);
  const id = params.get('session') ?? fallback?.s.id;
  const entry = sessions.find((x) => x.s.id === id)?.s;
  const laps = useSessionLaps(id);
  const notStored = laps.error instanceof ApiError && laps.error.status === 404;
  const set = (patch: Record<string, string>) => setParams({ ...Object.fromEntries(params), ...patch });

  const tabs = [
    { to: 'laps', label: t('analysis.laps') },
    { to: 'telemetry', label: t('analysis.telemetry') },
  ];
  return (
    <div className="mx-auto max-w-7xl p-4 md:p-6" data-testid="analysis">
      <TopBar title={t('analysis.title')} className="mb-4">
        <nav className="seg flex rounded-md bg-surface-2 p-1 text-sm">
          <SegIndicator />
          {tabs.map((x) => (
            <NavLink
              key={x.to}
              to={{ pathname: `/analysis/${x.to}`, search: params.toString() }}
              className={({ isActive }) =>
                `rounded px-3 py-1 ${isActive ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`
              }
            >
              {x.label}
            </NavLink>
          ))}
        </nav>
        <SessionSelect
          meetings={catalog.data?.meetings ?? []}
          value={id}
          onChange={(session) => set({ session })}
        />
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1996} />
      </TopBar>
      {catalog.isLoading || laps.isLoading ? (
        <p className="mt-4 text-ink-3">{t('common.loading')}</p>
      ) : notStored && id ? (
        <Download id={id} entry={entry} />
      ) : laps.error ? (
        <p className="mt-4 text-s-critical">{t('common.error', { message: laps.error.message })}</p>
      ) : laps.data ? (
        tab === 'laps' ? (
          <LapTimes key={id} data={laps.data} />
        ) : (
          <TelemetryAnalysis key={id} data={laps.data} session={id!} />
        )
      ) : (
        <p className="mt-4 text-ink-3">{t('analysis.pick')}</p>
      )}
    </div>
  );
}

function SessionSelect({
  meetings,
  value,
  onChange,
}: {
  meetings: CatalogMeeting[];
  value?: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const current = meetings.flatMap((m) => m.sessions).find((s) => s.id === value);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <PillSelect
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        aria-label={t('analysis.session')}
        data-testid="analysis-session"
        className="max-w-full min-w-0"
        selectClassName="max-w-full truncate text-sm"
      >
        {value ? null : <option value="">{t('analysis.pick')}</option>}
        {meetings.map((m) =>
          m.sessions.some((s) => s.replayable) ? (
            <optgroup key={m.key} label={m.name}>
              {m.sessions
                .filter((s) => s.replayable)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {m.name} · {s.sessionName}
                    {s.prepared ? ' ✓' : ''}
                  </option>
                ))}
            </optgroup>
          ) : null,
        )}
      </PillSelect>
      {current ? (
        <>
          <FidelityBadge fidelity={current.fidelity} />
          <span className="text-xs text-ink-3">
            {current.start
              ? formatDate(current.start, { day: '2-digit', month: 'short', year: 'numeric' })
              : ''}
          </span>
        </>
      ) : null}
    </div>
  );
}

/** A session that isn't stored on the server yet: download it, as the replay page does. */
function Download({ id, entry }: { id: string; entry?: CatalogEntry }) {
  const { t } = useTranslation();
  const [started, setStarted] = useState(false);
  return (
    <div className="glass mt-4 rounded-panel border border-line bg-surface-1 p-4 text-sm">
      <p className="mb-3 text-ink-2">
        {t('analysis.notStored', { name: entry ? `${entry.meetingName} · ${entry.sessionName}` : id })}
      </p>
      {started ? (
        <Progress id={id} />
      ) : (
        <button
          type="button"
          data-testid="analysis-download"
          onClick={() => {
            setStarted(true);
            void prepareReplay(id);
          }}
          className="rounded-md bg-ink-1 px-3 py-1.5 text-page"
        >
          {t('analysis.download')}
        </button>
      )}
    </div>
  );
}

function Progress({ id }: { id: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const status = useReplayStatus(id);
  const d = status.data;
  if (d?.state === 'ready') void queryClient.invalidateQueries({ queryKey: ['analysis', id] });
  if (d?.state === 'error')
    return <p className="text-s-critical">{t('replay.prepareFailed', { error: d.error })}</p>;
  const pct = d?.total ? Math.round(((d.done ?? 0) / d.total) * 100) : undefined;
  return (
    <div>
      <p className="mb-2 text-ink-3">
        {d?.step ? t(`replay.step.${d.step}`, { defaultValue: d.step }) : t('replay.preparing')}
      </p>
      <div
        className="h-1.5 w-64 overflow-hidden rounded-full bg-surface-3"
        role="progressbar"
        aria-valuenow={pct}
      >
        <div className="h-full bg-ink-1 transition-all" style={{ width: `${pct ?? 5}%` }} />
      </div>
    </div>
  );
}
