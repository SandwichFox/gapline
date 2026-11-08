// The start page: the next session with a countdown, the last race, the championship and the
// sessions stored on this server. The app opens here unless something is live (see App.tsx).

import type { ScheduleRound } from '@gapline/core';
import { Gamepad2, Play, Radio } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ContinueWatching, SpoilerControl, SpoilerNotice } from '../components/SpoilerControl';
import { useSettings } from '../lib/settings';
import { NextSessionHero } from '../components/NextSession';
import { MoreLink, PillLink, Section } from '../components/PageSection';
import { PodiumCards } from '../components/PodiumCards';
import { useCatalog, useResults, useSchedule, useServerStatus, useStandings } from '../lib/api';
import { formatDate } from '../lib/format';
import { chooseLiveSource, useGameSessions } from '../lib/game';
import { useWallNow } from '../lib/hooks';
import { lastRace, nextSession } from '../lib/schedule';

export function Home() {
  const { t } = useTranslation();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const year = new Date().getFullYear();
  const now = useWallNow(1000);
  const status = useServerStatus().data;
  const schedule = useSchedule(year);
  const rounds = schedule.data?.rounds ?? [];
  // Once the season is over, the next one's first weekend (when its calendar is out).
  const thisYear = nextSession(rounds, now);
  const following = useSchedule(year + 1, Boolean(schedule.data) && !thisYear);
  const next = thisYear ?? nextSession(following.data?.rounds ?? [], now);
  // The live session, unless the next session is already shown as on (known once the calendar is
  // in: shown before it, the banner could come and go again as the page loads).
  const settled = !schedule.isPending && !following.isFetching;
  const live =
    settled && status?.onAir && !(next && Date.parse(next.session.start) <= now) ? status.liveSession : null;

  return (
    // As formula1.com's home page: what is on or next first, then sections under big headings.
    <div className="page flex flex-col gap-12" data-testid="home">
      <div className="flex flex-col gap-4">
        {status?.game?.receiving ? (
          <OnNow
            icon={<Gamepad2 size={18} />}
            text={t('home.gameOn')}
            action={t('home.watchGame')}
            source="game"
            testId="home-game"
          />
        ) : null}
        {live ? (
          <OnNow
            icon={<Radio size={18} />}
            text={`${t('schedule.now')}: ${live.meetingName} – ${t(`schedule.session.${live.sessionName}`, { defaultValue: live.sessionName })}`}
            action={t('schedule.watchLive')}
            source="f1"
            testId="home-live"
          />
        ) : null}
        {next ? (
          <NextSessionHero
            year={thisYear ? year : year + 1}
            round={next.round}
            session={next.session}
            now={now}
          />
        ) : schedule.isPending || following.isFetching ? (
          // Its room, kept while the calendar loads, so the page under it doesn't jump down.
          <div
            aria-hidden
            className="placeholder min-h-[25rem] rounded-panel border border-line sm:min-h-[19rem] md:min-h-[18rem]"
            data-testid="next-session-placeholder"
          />
        ) : schedule.data ? (
          <section className="rounded-panel border border-line bg-surface-1 p-5 md:p-6">
            <h2 className="text-xl font-semibold">{t('home.seasonOver', { year })}</h2>
            <p className="mt-1 text-sm text-ink-2">{t('home.seasonOverHint')}</p>
          </section>
        ) : null}
        {schedule.error ? (
          <p className="text-s-critical">{t('common.error', { message: schedule.error.message })}</p>
        ) : null}
      </div>
      <SpoilerControl />
      <ContinueWatching />
      <Sessions year={year} />
      {spoilerFree ? (
        <SpoilerNotice />
      ) : (
        <>
          <LastRace year={year} round={lastRace(rounds, now)} loading={schedule.isPending} />
          <Season year={year} />
        </>
      )}
    </div>
  );
}

/** Something is live on this server (F1's live timing or the game): one tap to watch it. */
function OnNow({
  icon,
  text,
  action,
  source,
  testId,
}: {
  icon: ReactNode;
  text: string;
  action: string;
  source: 'f1' | 'game';
  testId: string;
}) {
  return (
    <section
      className="flex flex-wrap items-center gap-3 rounded-panel border border-accent bg-surface-1 px-4 py-3"
      data-testid={testId}
    >
      <span className="text-accent">{icon}</span>
      <span className="min-w-0 flex-1 font-medium">{text}</span>
      <PillLink to="/" primary onClick={() => chooseLiveSource(source)}>
        <Play size={14} /> {action}
      </PillLink>
    </section>
  );
}

/** The podium of the last race, with its replay. */
function LastRace({ year, round, loading }: { year: number; round?: ScheduleRound; loading: boolean }) {
  const { t } = useTranslation();
  const results = useResults(year, round?.round ?? 0, round !== undefined);
  const catalog = useCatalog(year);
  const replay = catalog.data?.meetings
    .find((m) => m.round === round?.round)
    ?.sessions.find((s) => s.kind === 'race' && s.replayable);
  const race = round?.sessions.find((s) => s.kind === 'race');
  return (
    <Section
      title={t('home.lastRace')}
      note={
        round ? `${round.name} · ${formatDate(race?.start, { day: '2-digit', month: 'short' })}` : undefined
      }
      more={
        round ? <MoreLink to={`/results/${year}/${round.round}`}>{t('schedule.results')}</MoreLink> : null
      }
      testId="last-race"
    >
      {round ? (
        <>
          <div className="overflow-x-auto rounded-panel border border-line bg-surface-1 px-2">
            <table className="f1-table w-full text-sm tabular">
              <thead>
                <tr>
                  <th className="w-12 px-3 text-left">{t('tower.pos')}</th>
                  <th className="px-3 text-left">{t('tower.driver')}</th>
                  <th className="px-3 text-left max-sm:hidden">{t('pits.team')}</th>
                  <th className="px-3 text-right">{t('results.time')}</th>
                </tr>
              </thead>
              <tbody>
                {results.isPending ? <PlaceholderRows rows={3} cols={4} /> : null}
                {(results.data?.race.slice(0, 3) ?? []).map((r) => (
                  <tr key={r.code}>
                    <td className="px-3">{r.position}</td>
                    <td className="px-3">
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: r.color ?? 'var(--ink-3)' }}
                        />
                        <span className="font-semibold">{r.name}</span>
                      </span>
                    </td>
                    <td className="px-3 text-ink-2 max-sm:hidden">{r.team}</td>
                    <td className="px-3 text-right">{r.time ?? r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {replay ? (
            <div className="mt-4">
              <PillLink to={`/replays/${replay.id}`} primary>
                <Play size={14} /> {t('home.watchReplay')}
              </PillLink>
            </div>
          ) : null}
        </>
      ) : loading ? (
        <div aria-hidden className="placeholder h-[9.5rem] rounded-panel border border-line" />
      ) : (
        <p className="text-sm text-ink-3">{t('home.noRace')}</p>
      )}
    </Section>
  );
}

/**
 * The championship as formula1.com's home page has it: under the racing line, the top three as
 * cards in their team's colours and the first six in a table, drivers or teams.
 */
function Season({ year }: { year: number }) {
  const { t } = useTranslation();
  const { data, isPending } = useStandings(year);
  const [of, setOf] = useState<'drivers' | 'teams'>('drivers');
  const rows = (of === 'drivers' ? data?.drivers : data?.constructors) ?? [];
  return (
    <section className="flex flex-col gap-4" data-testid="championship">
      <div className="racing-line" aria-hidden />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <h2 className="section-title">{t('home.seasonHeading', { year })}</h2>
        <div className="seg flex" role="tablist">
          {(['drivers', 'teams'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={of === k}
              onClick={() => setOf(k)}
              className="py-1 text-sm"
            >
              {t(`home.${k}`)}
            </button>
          ))}
        </div>
        {data?.round ? (
          <span className="ml-auto text-xs text-ink-3">
            {t('standings.afterRound', { round: data.round })}
          </span>
        ) : null}
      </div>
      {rows.length ? (
        <>
          <PodiumCards rows={rows} />
          <div className="overflow-x-auto rounded-panel border border-line bg-surface-1 px-2">
            <table className="f1-table w-full text-sm tabular">
              <thead>
                <tr>
                  <th className="w-12 px-3 text-left">{t('tower.pos')}</th>
                  <th className="px-3 text-left">{of === 'drivers' ? t('tower.driver') : t('home.teams')}</th>
                  {of === 'drivers' ? (
                    <th className="px-3 text-left max-sm:hidden">{t('pits.team')}</th>
                  ) : null}
                  <th className="px-3 text-right">{t('home.pts')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 6).map((r) => (
                  <tr key={r.name}>
                    <td className="px-3">{r.positionText}</td>
                    <td className="px-3">
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: r.color ?? 'var(--ink-3)' }}
                        />
                        <span className="font-semibold">{r.name}</span>
                      </span>
                    </td>
                    {of === 'drivers' ? <td className="px-3 text-ink-2 max-sm:hidden">{r.team}</td> : null}
                    <td className="px-3 text-right font-semibold">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-center">
            <PillLink to={`/standings?year=${year}`}>{t('home.fullStandings')}</PillLink>
          </div>
        </>
      ) : isPending ? (
        // The cards' and the table's room while the standings load.
        <div aria-hidden className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="placeholder min-h-36 rounded-panel" />
            ))}
          </div>
          <div className="placeholder h-[22.5rem] rounded-panel border border-line" />
        </div>
      ) : data ? (
        <p className="text-sm text-ink-3">{t('home.noStandings')}</p>
      ) : null}
    </section>
  );
}

/** The latest sessions stored on this server: F1 25 races and replays opened before. */
function Sessions({ year }: { year: number }) {
  const { t } = useTranslation();
  const catalog = useCatalog(year);
  const games = useGameSessions();
  const stored = (catalog.data?.meetings ?? []).flatMap((m) => m.sessions.filter((s) => s.prepared));
  const items = [
    ...(games.data ?? []).map((s) => ({ ...s, game: true })),
    ...stored.map((s) => ({ ...s, game: false })),
  ]
    .sort((a, b) => Date.parse(b.start ?? '') - Date.parse(a.start ?? ''))
    .slice(0, 5);
  return (
    <Section
      title={t('home.sessions')}
      more={<MoreLink to="/replays">{t('home.allReplays')}</MoreLink>}
      testId="recent-sessions"
    >
      {items.length ? (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-5">
          {items.map((s) => (
            <li key={s.id}>
              <Link to={`/replays/${s.id}`} className="group block">
                <span className="thumb relative block aspect-video overflow-hidden rounded-panel">
                  <span className="absolute top-2.5 left-2.5 rounded-sm bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-white uppercase">
                    {s.game ? 'F1 25' : t('header.replay')}
                  </span>
                  <span className="absolute bottom-2.5 left-2.5 grid size-8 place-items-center rounded-full border-2 border-white text-white">
                    {s.game ? <Gamepad2 size={14} /> : <Play size={13} />}
                  </span>
                </span>
                <span className="mt-2.5 block font-semibold leading-snug group-hover:underline">
                  {s.meetingName}
                </span>
                <span className="mt-0.5 block text-xs text-ink-3">
                  {t(`schedule.session.${s.sessionName}`, { defaultValue: s.sessionName })} ·{' '}
                  {formatDate(s.start, { day: '2-digit', month: 'short' })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : catalog.isPending || games.isPending ? (
        // Room for the tiles while the list loads.
        <ul aria-hidden className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i}>
              <span className="placeholder block aspect-video rounded-panel" />
              <span className="mt-2.5 block h-[1.375rem]" />
              <span className="mt-0.5 block h-4" />
            </li>
          ))}
        </ul>
      ) : catalog.data ? (
        <p className="text-sm text-ink-3">{t('home.noSessions')}</p>
      ) : null}
    </Section>
  );
}

/** Empty table rows of a table's usual height, while its rows load. */
function PlaceholderRows({ rows, cols }: { rows: number; cols: number }) {
  return Array.from({ length: rows }, (_, r) => (
    <tr key={r} aria-hidden>
      {Array.from({ length: cols }, (_, c) => (
        <td key={c} className={`px-3 ${c === 2 ? 'max-sm:hidden' : ''}`}>
          &nbsp;
        </td>
      ))}
    </tr>
  ));
}
