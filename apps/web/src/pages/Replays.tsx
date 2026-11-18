// The sessions there are to replay, as formula1.com's video pages: the latest weekend up front with
// its race a click away, then every weekend of the season, the latest first, to search and narrow
// down to one kind of session or those already on this server; the F1 25 sessions besides.

import type {
  CatalogEntry,
  CatalogMeeting,
  CatalogResponse,
  Fidelity,
  ScheduleRound,
  SessionKind,
} from '@gapline/core';
import { useQueries } from '@tanstack/react-query';
import {
  Check,
  Database,
  Download,
  FileText,
  Gamepad2,
  History,
  Play,
  Radio,
  Search,
  Star,
  X,
} from 'lucide-react';
import { createContext, useContext, useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { CircuitOutline } from '../components/map/CircuitOutline';
import { ContinueWatching, SpoilerControl } from '../components/ui/SpoilerControl';
import { PillLink, Section } from '../components/ui/PageSection';
import { PillSelect } from '../components/ui/PillSelect';
import { TopBar } from '../components/ui/TopBar';
import { ReplayPreview, type PreviewTarget } from '../components/replays/ReplayPreview';
import { api, replayDownloadUrl, useCatalog, useSchedule } from '../lib/data/api';
import { useReplayProgress, type ReplayProgress } from '../lib/session/replay-progress';
import { useWatchlist } from '../lib/session/watchlist';
import { countryFlag } from '../lib/data/f1media';
import { dateSpan, formatDate, place } from '../lib/ui/format';
import { useGameSessions, type GameSessionEntry } from '../lib/data/game';

const FIRST_YEAR = 1996;
/** Seasons with sectors, telemetry and radio: OpenF1 without a token, F1's archive with one. */
const FIRST_OPENF1_YEAR = 2023;
const FIRST_ARCHIVE_YEAR = 2018;

/** Which sessions the page shows. */
const FILTERS = ['all', 'race', 'sprint', 'qualifying', 'practice', 'stored'] as const;
type Filter = (typeof FILTERS)[number];
const KINDS: Record<Exclude<Filter, 'all' | 'stored'>, SessionKind[]> = {
  race: ['race'],
  sprint: ['sprint', 'sprint-qualifying'],
  qualifying: ['qualifying'],
  practice: ['practice'],
};

/** Opens a session's preview: the rows and tiles of the page call it. */
const OpenPreview = createContext<(target: PreviewTarget) => void>(() => {});

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function Replays() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('year')) || thisYear;
  const { data, isLoading, error } = useCatalog(year);
  // The calendar gives each weekend its flag and circuit outline.
  const schedule = useSchedule(year).data;
  const roundOf = (m: CatalogMeeting) =>
    m.round && (!m.start || m.start.startsWith(String(year)))
      ? schedule?.rounds.find((r) => r.round === m.round)
      : undefined;
  const years = Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => thisYear - i);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [allYears, setAllYears] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget>();
  const searching = allYears && query.trim().length > 1;
  // Every season, only while searching through all of them.
  const otherYears = useQueries({
    queries: years
      .filter((y) => y !== year)
      .map((y) => ({
        queryKey: ['catalog', y],
        queryFn: () => api<CatalogResponse>(`/api/catalog?year=${y}`),
        enabled: searching,
        staleTime: 10 * 60_000,
      })),
  });
  const loadedYears = otherYears.filter((q) => q.data).length + (data ? 1 : 0);

  // Weekends with something to replay, the latest first; testing, without a round, by its date
  // like the rest. Those still to come are on the schedule.
  const meetings = useMemo(
    () =>
      (searching
        ? [data, ...otherYears.map((q) => q.data)].flatMap((c) => c?.meetings ?? [])
        : (data?.meetings ?? [])
      )
        .filter((m) => m.sessions.some((s) => s.replayable))
        .sort((a, b) => Date.parse(b.start ?? '') - Date.parse(a.start ?? '')),
    // The other seasons' queries are a new list on each render; their data is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, searching, ...otherYears.map((q) => q.data)],
  );
  const latest = (data?.meetings ?? [])
    .filter((m) => m.round && m.sessions.some((s) => s.replayable))
    .sort((a, b) => Date.parse(b.start ?? '') - Date.parse(a.start ?? ''))[0];
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return meetings
      .filter(
        (m) => !q || fold([m.name, m.country, m.location, m.circuit].filter(Boolean).join(' ')).includes(q),
      )
      .map((m) => ({
        ...m,
        sessions: m.sessions.filter((s) =>
          filter === 'all'
            ? true
            : filter === 'stored'
              ? s.prepared || s.sources.includes('recording')
              : KINDS[filter].includes(s.kind),
        ),
      }))
      .filter((m) => m.sessions.length > 0);
  }, [meetings, filter, query]);

  return (
    <OpenPreview.Provider value={setPreview}>
      <div className="page">
        <TopBar title={t('replays.title')} className="mb-4">
          <label className="ml-auto flex items-center gap-2 text-sm text-ink-2">
            {t('replays.season')}
            <PillSelect
              value={year}
              onChange={(e) => setParams({ year: e.target.value })}
              selectClassName="text-sm"
              data-testid="season-select"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </PillSelect>
          </label>
        </TopBar>

        <div className="flex flex-col gap-12">
          <SpoilerControl />
          {/* Side by side where there is room. */}
          <div className="grid gap-12 empty:hidden lg:grid-cols-2" data-testid="replay-shelf">
            <ContinueWatching listClassName="sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2" />
            <Watchlist />
          </div>
          <div className="flex flex-col gap-3 empty:hidden">
            {data?.sources.openf1 === 'locked' ? (
              <p
                role="status"
                className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2"
              >
                {t('replays.openf1Locked')}
              </p>
            ) : null}
            {year < (data?.sources.archive === 'ok' ? FIRST_ARCHIVE_YEAR : FIRST_OPENF1_YEAR) ? (
              <p className="text-sm text-ink-3">
                {t('replays.lapsOnlyNote', {
                  year: data?.sources.archive === 'ok' ? FIRST_ARCHIVE_YEAR : FIRST_OPENF1_YEAR,
                })}
              </p>
            ) : null}
            {latest ? (
              <Latest meeting={latest} round={roundOf(latest)} />
            ) : isLoading ? (
              // The latest weekend's room while the list loads, so the weekends don't jump down.
              <div
                aria-hidden
                className="placeholder min-h-[17rem] rounded-panel border border-line sm:min-h-[15.75rem] md:min-h-[16.5rem]"
              />
            ) : null}
          </div>

          <GameSessions />

          <Section title={t('replays.weekends')} testId="replay-weekends">
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <label className="relative flex min-w-0 items-center max-sm:w-full">
                <Search size={15} className="pointer-events-none absolute left-3 text-ink-3" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('replays.search')}
                  aria-label={t('replays.search')}
                  data-testid="replay-search"
                  className="w-full rounded-full border border-line bg-surface-2 py-1.5 pr-3 pl-9 text-sm sm:w-64"
                />
              </label>
              <button
                type="button"
                aria-pressed={allYears}
                onClick={() => setAllYears(!allYears)}
                data-testid="replay-all-years"
                title={t('replays.allYearsTitle')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${
                  allYears ? 'bg-accent text-white' : 'bg-surface-2 text-ink-2 hover:text-ink-1'
                }`}
              >
                <History size={14} /> {t('replays.allYears')}
              </button>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('replays.show')}>
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={filter === f}
                    onClick={() => setFilter(f)}
                    data-testid={`replay-filter-${f}`}
                    className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                      filter === f ? 'bg-ink-1 text-page' : 'bg-surface-2 text-ink-2 hover:text-ink-1'
                    }`}
                  >
                    {t(`replays.filter.${f}`)}
                  </button>
                ))}
              </div>
              <span className="flex gap-3 text-xs text-ink-3 sm:ml-auto" data-testid="fidelity-legend">
                {(['full', 'timing', 'laps'] as const).map((f) => (
                  <span key={f} className="inline-flex items-center gap-1.5" title={t(`fidelity.${f}Title`)}>
                    <FidelityDot fidelity={f} />
                    {t(`fidelity.${f}`)}
                  </span>
                ))}
              </span>
            </div>

            {searching && loadedYears < years.length ? (
              <p className="mb-3 text-sm text-ink-3" role="status" data-testid="replay-search-progress">
                {t('replays.searchingYears', { done: loadedYears, total: years.length })}
              </p>
            ) : null}
            {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
            {error ? (
              <p className="text-s-critical">{t('common.error', { message: String(error.message) })}</p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="meetings">
              {shown.map((m) => (
                <MeetingCard
                  key={`${m.start?.slice(0, 4)}-${m.key}`}
                  meeting={m}
                  round={roundOf(m)}
                  showYear={searching}
                />
              ))}
            </div>
            {data && meetings.length === 0 ? <p className="text-ink-3">{t('replays.none')}</p> : null}
            {meetings.length > 0 && shown.length === 0 ? (
              <p className="text-ink-3">{t('replays.noMatch')}</p>
            ) : null}
          </Section>
        </div>
        {preview ? <ReplayPreview target={preview} onClose={() => setPreview(undefined)} /> : null}
      </div>
    </OpenPreview.Provider>
  );
}

const sessionName = (t: ReturnType<typeof useTranslation>['t'], s: { sessionName: string }) =>
  t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName });

/** The latest weekend as a red hero like the start page's: its race (or latest session) to watch,
 * its summary, and the rest of it. */
function Latest({ meeting: m, round }: { meeting: CatalogMeeting; round?: ScheduleRound }) {
  const { t } = useTranslation();
  const open = useContext(OpenPreview);
  const progress = useReplayProgress((x) => x.entries);
  const playable = m.sessions.filter((s) => s.replayable);
  const main = playable.find((s) => s.kind === 'race') ?? playable.at(-1)!;
  const flag = countryFlag(round?.country ?? m.country, 80);
  return (
    <section
      className="podium-card accent-hero relative overflow-hidden rounded-panel p-5 md:p-6"
      style={{ '--team': 'var(--accent)' } as CSSProperties}
      data-testid="replay-latest"
    >
      {round?.outline?.length ? (
        <CircuitOutline
          points={round.outline}
          className="absolute top-5 right-6 size-32 text-white opacity-25 max-sm:hidden"
        />
      ) : null}
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className="hero-badge rounded border border-white/60 px-1.5 font-display text-xs leading-5">
            R{m.round}
          </span>
          {flag ? (
            <img src={flag} alt="" className="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/20" />
          ) : null}
          <span className="text-white/85">
            {t('replays.latest')}
            {m.start ? ` · ${formatDate(m.start, { day: '2-digit', month: 'short' })}` : ''}
          </span>
        </div>
        <h2 className="mt-2 font-display text-3xl leading-none font-extrabold md:text-4xl">{m.name}</h2>
        <p className="mt-2 text-white/85">{place(m.circuit, m.location, m.country)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <PillLink to={`/replays/${main.id}`} light primary>
            <Play size={14} /> {t('replays.watch', { session: sessionName(t, main) })}
          </PillLink>
          {main.prepared ? (
            <PillLink to={`/summary/${main.id}`} light>
              <FileText size={14} /> {t('summary.link')}
            </PillLink>
          ) : null}
        </div>
        <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {m.sessions.map((s) => (
            <li key={s.id}>
              {s.replayable ? (
                <button
                  type="button"
                  data-testid="latest-session"
                  onClick={() => open({ session: s, meeting: m, round })}
                  className={`relative flex h-full w-full flex-col overflow-hidden rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:border-white hover:bg-white/20 ${s === main ? 'border-white bg-white/20' : 'border-white/15 bg-black/20'}`}
                >
                  <span
                    className={`text-xs ${s.kind === 'race' ? 'font-semibold text-white' : 'text-white/75'}`}
                  >
                    {sessionName(t, s)}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 tabular">
                    <FidelityDot fidelity={s.fidelity} />
                    {s.start
                      ? formatDate(s.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
                      : ''}
                    {progress[s.id]?.complete ? (
                      <Check size={12} className="ml-auto" aria-label={t('replays.seen')} />
                    ) : null}
                  </span>
                  <ProgressLine entry={progress[s.id]} light />
                </button>
              ) : (
                <span className="flex h-full flex-col rounded-lg border border-white/15 px-3 py-2 text-sm text-white/60">
                  <span className="text-xs">{sessionName(t, s)}</span>
                  <span className="mt-0.5">{t('replays.notYet')}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const GAME_SHOWN = 8;

/** Sessions recorded from the F1 25 game, newest first; only when there are any. */
function GameSessions() {
  const { t } = useTranslation();
  const { data } = useGameSessions();
  const [all, setAll] = useState(false);
  if (!data?.length) return null;
  const shown = all ? data : data.slice(0, GAME_SHOWN);
  return (
    <Section
      title={t('game.replays.title')}
      note={t('game.replays.count', { count: data.length })}
      testId="game-sessions"
    >
      <ul className="grid grid-cols-1 gap-x-6 rounded-panel border border-line bg-surface-1 p-3 sm:grid-cols-2">
        {shown.map((s) => (
          <GameSessionRow key={s.id} session={s} />
        ))}
      </ul>
      {data.length > GAME_SHOWN ? (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm font-bold hover:underline">
          {all ? t('game.replays.fewer') : t('game.replays.all', { count: data.length })}
        </button>
      ) : null}
    </Section>
  );
}

function GameSessionRow({ session: s }: { session: GameSessionEntry }) {
  const { t } = useTranslation();
  return (
    <li className="group flex items-center">
      <Link
        to={`/replays/${s.id}`}
        data-testid="game-session-link"
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2"
      >
        <Gamepad2 size={14} className="shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1 truncate">
          {s.meetingName.replace(/ \(F1 25\)$/, '')} · {s.sessionName}
        </span>
        {s.live ? (
          <span className="rounded bg-s-critical/15 px-1 text-[0.625rem] font-semibold text-s-critical uppercase">
            {t('header.live')}
          </span>
        ) : !s.complete ? (
          <span className="text-[0.625rem] text-ink-3" title={t('game.replays.partialTitle')}>
            {t('game.replays.partial')}
          </span>
        ) : null}
        <span className="text-xs text-ink-3 tabular">
          {s.start
            ? formatDate(s.start, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
            : ''}
        </span>
      </Link>
      {!s.live ? (
        <DownloadLink id={s.id} testId="game-download" />
      ) : (
        <span className="w-[26px]" aria-hidden />
      )}
    </li>
  );
}

function MeetingCard({
  meeting: m,
  round,
  showYear,
}: {
  meeting: CatalogMeeting;
  round?: ScheduleRound;
  showYear?: boolean;
}) {
  const { t } = useTranslation();
  const flag = countryFlag(round?.country ?? m.country, 80);
  return (
    <article className="flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1">
      <header className="relative px-4 pt-4 pb-3">
        {round?.outline?.length ? (
          <CircuitOutline
            points={round.outline}
            className="absolute right-4 bottom-3 size-14 text-ink-3 opacity-60"
          />
        ) : null}
        <div className="flex items-baseline gap-2 font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
          <span>
            {showYear && m.start ? `${m.start.slice(0, 4)} · ` : ''}
            {m.round ? t('replays.round', { round: m.round }) : t('replays.testing')}
          </span>
          <span className="ml-auto tabular">
            {dateSpan(m.sessions.map((s) => s.start)) ||
              (m.start ? formatDate(m.start, { day: '2-digit', month: 'short' }) : '')}
          </span>
        </div>
        <h2 className="mt-2 flex min-w-0 items-center gap-2 pr-16 font-display text-2xl leading-none font-extrabold">
          {flag ? (
            <img
              src={flag}
              alt=""
              loading="lazy"
              className="h-5 w-7 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
            />
          ) : null}
          <span className="truncate">{m.country ?? m.name}</span>
        </h2>
        <p className="mt-1.5 truncate pr-16 text-sm font-semibold">{m.name}</p>
        <p className="truncate pr-16 text-xs text-ink-3">{place(m.circuit, m.location)}</p>
      </header>
      <ul className="mt-auto flex flex-col border-t border-line p-2">
        {m.sessions.map((s) => (
          <SessionRow key={s.id} session={s} meeting={m} round={round} />
        ))}
      </ul>
    </article>
  );
}

function SessionRow({
  session: s,
  meeting: m,
  round,
}: {
  session: CatalogEntry;
  meeting: CatalogMeeting;
  round?: ScheduleRound;
}) {
  const { t } = useTranslation();
  const open = useContext(OpenPreview);
  const progress = useReplayProgress((x) => x.entries[s.id]);
  const saved = useWatchlist((x) => x.entries.some((e) => e.id === s.id));
  const race = s.kind === 'race';
  const content = (
    <>
      <span
        className={`grid size-6 shrink-0 place-items-center rounded-full ${
          !s.replayable ? 'text-ink-3' : race ? 'bg-accent text-white' : 'bg-surface-3 text-ink-2'
        }`}
        aria-hidden
      >
        {progress?.complete ? <Check size={11} /> : <Play size={10} className="ml-px" />}
      </span>
      <span className={`min-w-0 flex-1 truncate ${race ? 'font-bold' : ''}`}>{sessionName(t, s)}</span>
      {saved ? (
        <span title={t('watchlist.saved')}>
          <Star size={12} className="text-s-warning" fill="currentColor" />
        </span>
      ) : null}
      {s.sources.includes('recording') ? (
        <span title={t('replays.recorded')}>
          <Radio size={12} className="text-accent" />
        </span>
      ) : null}
      <FidelityDot fidelity={s.fidelity} />
      <span className="text-xs text-ink-3 tabular">
        {s.start ? formatDate(s.start, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
      </span>
    </>
  );
  return (
    <li className="flex items-center">
      {s.replayable ? (
        <button
          type="button"
          onClick={() => open({ session: s, meeting: m, round })}
          data-testid="session-link"
          data-seen={progress?.complete ? 'true' : undefined}
          className="relative flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2"
        >
          {content}
          <ProgressLine entry={progress} />
        </button>
      ) : (
        <div
          className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-sm text-ink-3"
          title={t('replays.notYet')}
        >
          {content}
        </div>
      )}
      {/* Sessions stored on this server can be saved as a file. */}
      {s.prepared ? <DownloadLink id={s.id} /> : <span className="w-[26px]" aria-hidden />}
    </li>
  );
}

/** How far a session was watched, as a thin line along the bottom of its row. */
function ProgressLine({ entry, light }: { entry?: ReplayProgress; light?: boolean }) {
  if (!entry || entry.complete || entry.t <= entry.start + 5000) return null;
  const pct = Math.round(((entry.t - entry.start) / (entry.end - entry.start)) * 100);
  return (
    <span
      className={`absolute inset-x-0 bottom-0 h-0.5 ${light ? 'bg-white/20' : 'bg-surface-3'}`}
      data-testid="session-progress"
      aria-hidden
    >
      <span className={`block h-full ${light ? 'bg-white' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
    </span>
  );
}

/** Sessions put aside to watch later. */
function Watchlist() {
  const { t } = useTranslation();
  const entries = useWatchlist((x) => x.entries);
  const progress = useReplayProgress((x) => x.entries);
  if (!entries.length) return null;
  return (
    <Section
      title={t('watchlist.title')}
      note={t('watchlist.count', { count: entries.length })}
      testId="watchlist"
    >
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
        {entries.map((e) => {
          const flag = countryFlag(e.country, 80);
          return (
            <li
              key={e.id}
              className="group relative flex items-center gap-3 overflow-hidden rounded-panel border border-line bg-surface-1 px-3 py-2.5"
            >
              {flag ? (
                <img
                  src={flag}
                  alt=""
                  className="h-5 w-7 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
                />
              ) : (
                <Star size={16} className="shrink-0 text-s-warning" />
              )}
              <Link to={`/replays/${e.id}`} className="min-w-0 flex-1" data-testid="watchlist-link">
                <span className="block truncate text-sm font-bold">{e.meeting}</span>
                <span className="block truncate text-xs text-ink-3">
                  {t(`schedule.session.${e.session}`, { defaultValue: e.session })}
                  {e.year ? ` · ${e.year}` : ''}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => useWatchlist.getState().remove(e.id)}
                aria-label={t('watchlist.remove')}
                title={t('watchlist.remove')}
                className="rounded-md p-1 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
              >
                <X size={14} />
              </button>
              <ProgressLine entry={progress[e.id]} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function DownloadLink({ id, testId = 'replay-download' }: { id: string; testId?: string }) {
  const { t } = useTranslation();
  return (
    <a
      href={replayDownloadUrl(id)}
      download
      data-testid={testId}
      title={t('replays.download')}
      aria-label={t('replays.download')}
      className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
    >
      <Download size={13} />
    </a>
  );
}

/** How much a session has, as a dot in its colour (the badge's, smaller). */
function FidelityDot({ fidelity }: { fidelity: Fidelity }) {
  const { t } = useTranslation();
  return (
    <span
      title={t(`fidelity.${fidelity}Title`)}
      aria-label={t(`fidelity.${fidelity}Title`)}
      className={`inline-block size-2 shrink-0 rounded-full ${
        fidelity === 'full' ? 'bg-t-green' : fidelity === 'timing' ? 'bg-t-pit' : 'bg-ink-3'
      }`}
    />
  );
}

export function FidelityBadge({ fidelity }: { fidelity: Fidelity }) {
  const { t } = useTranslation();
  return (
    <span
      title={t(`fidelity.${fidelity}Title`)}
      className={`inline-flex items-center gap-1 rounded px-1 text-[0.625rem] font-semibold uppercase ${
        fidelity === 'full'
          ? 'bg-t-green/15 text-t-green'
          : fidelity === 'timing'
            ? 'bg-t-pit/15 text-t-pit'
            : 'bg-surface-3 text-ink-2'
      }`}
    >
      <Database size={9} />
      {t(`fidelity.${fidelity}`)}
    </span>
  );
}
