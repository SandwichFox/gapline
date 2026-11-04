// Analysis of any session on the server: lap times and telemetry, like f1cosmos' "Lap Records" and
// "Telemetry" pages. Sessions that aren't stored yet can be downloaded from here.

import type { CatalogEntry, CatalogMeeting } from '@gapline/core';
import { useQueryClient } from '@tanstack/react-query';
import { Download as DownloadIcon, FileText, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useSearchParams } from 'react-router';
import { PillDownload, PillLink } from '../../components/PageSection';
import { PillSelect } from '../../components/PillSelect';
import { TopBar } from '../../components/TopBar';
import {
  ApiError,
  deleteSession,
  lapsCsvUrl,
  prepareReplay,
  useCatalog,
  useReplayStatus,
  useSessionLaps,
} from '../../lib/api';
import { readAdmin } from '../../lib/admin';
import { formatDate, place } from '../../lib/format';
import { FidelityBadge } from '../Replays';
import { YearSelect } from '../Schedule';
import { LapTimes } from './LapTimes';
import { TelemetryAnalysis } from './TelemetryAnalysis';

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
    <div className="page" data-testid="analysis">
      <TopBar title={t('analysis.title')} className="mb-4">
        <YearSelect year={year} onChange={(y) => setParams({ year: String(y) })} from={1996} />
      </TopBar>
      <div className="flex flex-col gap-6">
        <SessionHeader
          meetings={catalog.data?.meetings ?? []}
          value={id}
          laps={laps.data !== undefined}
          onChange={(session) => set({ session })}
        />
        <nav className="seg flex border-b border-line text-sm md:text-base">
          {tabs.map((x) => (
            <NavLink
              key={x.to}
              to={{ pathname: `/analysis/${x.to}`, search: params.toString() }}
              className="py-2.5"
            >
              {x.label}
            </NavLink>
          ))}
        </nav>
        {catalog.isLoading || laps.isLoading ? (
          <p className="text-ink-3">{t('common.loading')}</p>
        ) : notStored && id ? (
          <Download id={id} entry={entry} />
        ) : laps.error ? (
          <p className="text-s-critical">{t('common.error', { message: laps.error.message })}</p>
        ) : laps.data ? (
          tab === 'laps' ? (
            <LapTimes key={id} data={laps.data} />
          ) : (
            <TelemetryAnalysis key={id} data={laps.data} session={id!} />
          )
        ) : (
          <p className="text-ink-3">{t('analysis.pick')}</p>
        )}
      </div>
    </div>
  );
}

/**
 * The session analysed, as the replays' latest weekend: the Grand Prix big, its other sessions a
 * click away, any other session from the menu, and its replay and summary.
 */
function SessionHeader({
  meetings,
  value,
  laps,
  onChange,
}: {
  meetings: CatalogMeeting[];
  value?: string;
  /** Its laps are on the server: a summary can be made. */
  laps: boolean;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const meeting = meetings.find((m) => m.sessions.some((s) => s.id === value));
  const current = meeting?.sessions.find((s) => s.id === value);
  const name = (s: CatalogEntry) => t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName });
  return (
    <section
      className="relative overflow-hidden rounded-panel border border-line bg-surface-1 p-5 md:p-6"
      data-testid="analysis-header"
    >
      <div aria-hidden className="speed-lines pointer-events-none absolute inset-y-0 right-0 w-1/2" />
      <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
            {meeting?.round
              ? t('replays.round', { round: meeting.round })
              : meeting
                ? t('replays.testing')
                : ''}
            {current?.start
              ? ` · ${formatDate(current.start, { day: '2-digit', month: 'short', year: 'numeric' })}`
              : ''}
          </div>
          <h2 className="mt-1.5 font-display text-3xl leading-none font-extrabold md:text-4xl">
            {meeting?.name ?? t('analysis.pick')}
          </h2>
          {meeting ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-ink-2">
              {current ? <span className="font-semibold text-ink-1">{name(current)}</span> : null}
              {current ? <FidelityBadge fidelity={current.fidelity} /> : null}
              <span>{place(meeting.circuit, meeting.location, meeting.country)}</span>
            </p>
          ) : null}
        </div>
        <SessionSelect meetings={meetings} value={value} onChange={onChange} />
      </div>
      {meeting ? (
        <div className="relative mt-5 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('analysis.session')}>
            {meeting.sessions
              .filter((s) => s.replayable)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={s.id === value}
                  onClick={() => onChange(s.id)}
                  data-testid="analysis-weekend-session"
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                    s.id === value ? 'bg-ink-1 text-page' : 'bg-surface-2 text-ink-2 hover:text-ink-1'
                  }`}
                >
                  {name(s)}
                </button>
              ))}
          </div>
          {current ? (
            <span className="flex flex-wrap gap-2 lg:ml-auto">
              <PillLink to={`/replays/${current.id}`}>
                <Play size={14} /> {t('header.replay')}
              </PillLink>
              {laps ? (
                <PillLink to={`/summary/${current.id}`}>
                  <FileText size={14} /> {t('summary.link')}
                </PillLink>
              ) : null}
              {laps ? (
                <PillDownload href={lapsCsvUrl(current.id)} testId="analysis-laps-csv">
                  <DownloadIcon size={14} /> {t('analysis.exportLaps')}
                </PillDownload>
              ) : null}
              {current.prepared ? <DeleteSession entry={current} /> : null}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Removes the session from the server, for the admin (the token is set in the settings). */
function DeleteSession({ entry }: { entry: CatalogEntry }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const admin = readAdmin().value;
  if (!admin) return null;
  const name = `${entry.meetingName} · ${entry.sessionName}`;
  return (
    <>
      <button
        type="button"
        data-testid="analysis-delete"
        onClick={() => {
          if (!window.confirm(t('analysis.deleteConfirm', { name }))) return;
          setError(undefined);
          deleteSession(entry.id, admin).then(
            () => {
              queryClient.removeQueries({ queryKey: ['analysis', entry.id] });
              queryClient.removeQueries({ queryKey: ['lap-telemetry', entry.id] });
              void queryClient.invalidateQueries({ queryKey: ['catalog'] });
              void queryClient.invalidateQueries({ queryKey: ['analysis', entry.id] });
            },
            (err: Error) => setError(err.message),
          );
        }}
        className="inline-flex items-center gap-1.5 rounded-full border-2 border-s-critical px-4 py-1.5 text-sm font-bold text-s-critical hover:bg-s-critical hover:text-page"
      >
        <Trash2 size={14} /> {t('analysis.deleteSession')}
      </button>
      {error ? (
        <span className="text-sm text-s-critical">{t('analysis.deleteFailed', { message: error })}</span>
      ) : null}
    </>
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
  return (
    <PillSelect
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      aria-label={t('analysis.session')}
      data-testid="analysis-session"
      className="max-w-full min-w-0 lg:max-w-sm"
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
  );
}

/** A session that isn't stored on the server yet: download it, as the replay page does. */
function Download({ id, entry }: { id: string; entry?: CatalogEntry }) {
  const { t } = useTranslation();
  const [started, setStarted] = useState(false);
  return (
    <div className="rounded-panel border border-line bg-surface-1 p-4 text-sm">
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
          className="rounded-full bg-accent px-4 py-1.5 font-bold text-white"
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
