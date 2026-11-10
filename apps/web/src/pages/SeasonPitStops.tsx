// A season's pit stops, in the look of the driver, team and standings pages: the three quickest as
// cards in their team's colour, then the ten quickest with photos, flags and logos, each team
// against the median stop of every race (pit lanes differ in length, so plain times would favour
// short ones), how steady each team was, and every race's quickest stop. Where the time standing
// in the box is known (DHL from 2018, OpenF1 from 2025) the quickest stops are ranked by it, with
// DHL's video of each race's fastest stop.

import { seasonPitStops, type SeasonResponse, type StandingStop } from '@gapline/core';
import { ChevronLeft, Play, X } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Headshot, Photo, SplitName, TeamLogo } from '../components/profile/parts';
import { StatTile, StatTiles } from '../components/ui/StatTiles';
import { TopBar } from '../components/ui/TopBar';
import { usePitStops, useSeason } from '../lib/data/api';
import { countryFlag, nationalityFlag, teamLogo } from '../lib/data/f1media';
import { usePhotos } from '../lib/data/photos';
import { SeasonState, teamName, useYear } from './Drivers';
import { YearSelect } from './Schedule';

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(2)} s`;
const shortName = (name: string) => name.replace(/ Grand Prix$/, '');
/** DHL's award pages, credited with each video. */
const DHL_AWARD = 'https://inmotion.dhl/en/formula-1/fastest-pit-stop-award';
type Stats = ReturnType<typeof seasonPitStops>;
type Standing = NonNullable<Stats['stationary']>;

/** One of the quickest stops, whichever way they are ranked. */
interface Quick {
  round: number;
  name: string;
  driver: string;
  team: string;
  lap?: number;
  /** The figure it is ranked by: the time standing still, or the time against the race median. */
  figure: string;
  /** Seconds in the pit lane. */
  duration?: number;
  stop?: StandingStop;
}

export function SeasonPitStops() {
  const { t } = useTranslation();
  const [year, setYear] = useYear();
  const season = useSeason(year);
  const pits = usePitStops(year);
  const stats = useMemo(
    () => (season.data && pits.data ? seasonPitStops(season.data, pits.data) : undefined),
    [season.data, pits.data],
  );
  return (
    <div className="page" data-testid="pit-season">
      <TopBar title={t('pitSeason.title')} className="mb-4">
        <Link
          to={`/teams?year=${year}`}
          className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink-1"
        >
          <ChevronLeft size={16} />
          {t('teams.all')}
        </Link>
        <YearSelect year={year} onChange={setYear} from={2012} />
      </TopBar>
      <SeasonState
        year={year}
        season={season.data}
        isLoading={season.isLoading || pits.isLoading}
        error={season.error ?? pits.error}
        onYear={setYear}
      />
      {season.data?.drivers.length && stats ? (
        stats.count ? (
          <Body season={season.data} stats={stats} />
        ) : (
          <p className="text-ink-2" data-testid="pit-season-empty">
            {t('pitSeason.none', { year })}
          </p>
        )
      ) : null}
    </div>
  );
}

function Body({ season, stats }: { season: SeasonResponse; stats: Stats }) {
  const { t } = useTranslation();
  const photos = usePhotos(season.year, season);
  const colorOf = (team: string) => season.teams.find((x) => x.id === team)?.color ?? 'var(--accent)';
  const standing = stats.stationary?.fastest.length ? stats.stationary : undefined;
  const quick: Quick[] = standing
    ? standing.fastest.map((s) => ({
        round: s.round,
        name: s.name,
        driver: s.driver,
        team: s.team,
        lap: s.lap,
        figure: `${standingTime(standing, s.stationary)} s`,
        duration: s.duration,
        stop: s,
      }))
    : stats.fastest.map((s) => ({
        round: s.round,
        name: s.name,
        driver: s.driver,
        team: s.team,
        lap: s.lap,
        figure: signed(s.delta),
        duration: s.duration,
      }));
  const quickest = stats.teams[0];
  const steadiest = [...stats.teams].filter((x) => x.stops >= 5).sort((a, b) => a.spread - b.spread)[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="pit-season-podium">
        {quick.slice(0, 3).map((q, i) => (
          <PodiumStop
            key={`${q.round}-${q.driver}-${q.lap ?? i}`}
            q={q}
            place={i + 1}
            season={season}
            photos={photos(q.driver, 320)}
            note={standing ? undefined : t('pitSeason.vsRaceMedian')}
          />
        ))}
      </div>

      <StatTiles testId="pit-season-figures">
        {quickest ? (
          <StatTile
            label={t('pitSeason.quickest')}
            value={teamName(season, quickest.id)}
            sub={t('pitSeason.vsMedian', { delta: signed(quickest.delta) })}
            color={colorOf(quickest.id)}
          />
        ) : null}
        {standing?.teams[0] ? (
          <StatTile
            label={t('pitSeason.quickestStandingTeam')}
            value={teamName(season, standing.teams[0].id)}
            sub={t('pitSeason.averageOf', { time: standing.teams[0].mean.toFixed(2) })}
            color={colorOf(standing.teams[0].id)}
          />
        ) : null}
        {steadiest ? (
          <StatTile
            label={t('pitSeason.steadiest')}
            value={teamName(season, steadiest.id)}
            sub={t('pitSeason.spreadOf', { spread: steadiest.spread.toFixed(2) })}
            color={colorOf(steadiest.id)}
          />
        ) : null}
        <StatTile
          label={t('pitSeason.counted')}
          value={stats.count}
          sub={t('pitSeason.excluded', { count: stats.excluded })}
        />
      </StatTiles>

      <Panel
        title={t('pitSeason.top')}
        note={t(
          standing
            ? standing.dhl
              ? 'pitSeason.topNoteDhl'
              : 'pitSeason.topNoteOpenf1'
            : 'pitSeason.topNote',
        )}
      >
        <table className="f1-table w-full text-sm tabular" data-testid="pit-season-top">
          <thead>
            <tr>
              <th className="w-10 px-2 text-right">{t('tower.pos')}</th>
              <th className="px-2 text-left">{t('pitSeason.driver')}</th>
              <th className="px-2 text-left max-sm:hidden">{t('season.gp')}</th>
              <th className="px-2 text-right">{standing ? t('pitSeason.standing') : t('pitSeason.delta')}</th>
              <th className="px-2 text-right max-md:hidden">{t('pitSeason.pitLane')}</th>
              <th className="w-10 px-2" aria-label={t('pitSeason.video')} />
            </tr>
          </thead>
          <tbody>
            {quick.map((q, i) => (
              <tr key={`${q.round}-${q.driver}-${q.lap ?? i}`} className="hover:bg-surface-2/60">
                <td className="px-2 text-right font-display text-base font-bold">{i + 1}</td>
                <td className="px-2">
                  <DriverIdentity
                    season={season}
                    id={q.driver}
                    team={q.team}
                    photos={photos(q.driver, 160)}
                  />
                </td>
                <td className="px-2 max-sm:hidden">
                  <Race season={season} round={q.round} name={q.name} lap={q.lap} />
                </td>
                <td className="px-2 text-right font-display text-base font-bold whitespace-nowrap">
                  {q.figure}
                </td>
                <td className="px-2 text-right text-ink-2 max-md:hidden">
                  {q.duration !== undefined ? q.duration.toFixed(3) : '–'}
                </td>
                <td className="px-2 text-right">{q.stop?.video ? <PitVideo stop={q.stop} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {standing ? <StandingTeams season={season} standing={standing} /> : null}
        <LaneTeams season={season} stats={stats} />
      </div>

      <Panel title={t('pitSeason.byRace')} note={t('pitSeason.note')}>
        <table className="f1-table w-full text-sm tabular" data-testid="pit-season-rounds">
          <thead>
            <tr>
              <th className="px-2 text-left">{t('season.gp')}</th>
              <th className="px-2 text-right max-sm:hidden">{t('pitSeason.stops')}</th>
              <th className="px-2 text-right max-sm:hidden">{t('pitSeason.median')}</th>
              <th className="px-2 text-left">{t('pitSeason.fastestStop')}</th>
              <th className="px-2 text-right">{t('pitSeason.time')}</th>
              {standing ? (
                <th className="px-2 text-left max-md:hidden" colSpan={2}>
                  {t('pitSeason.standingFastest')}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {stats.rounds.map((r) => {
              const quickest = standing?.rounds[r.round];
              return (
                <tr key={r.round} className="hover:bg-surface-2/60">
                  <td className="px-2">
                    <Race season={season} round={r.round} name={r.name} />
                  </td>
                  <td className="px-2 text-right text-ink-2 max-sm:hidden">{r.stops}</td>
                  <td className="px-2 text-right text-ink-2 max-sm:hidden">{r.median.toFixed(1)}</td>
                  <td className="px-2">
                    <DriverIdentity
                      season={season}
                      id={r.fastest.driver}
                      team={r.fastest.team}
                      photos={photos(r.fastest.driver, 160)}
                      compact
                    />
                  </td>
                  <td className="px-2 text-right font-display font-bold">{r.fastest.duration.toFixed(3)}</td>
                  {standing ? (
                    <>
                      <td className="px-2 whitespace-nowrap max-md:hidden">
                        {quickest ? (
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="h-3.5 w-1 rounded-sm"
                              style={{ background: colorOf(quickest.team) }}
                            />
                            <span className="text-ink-2">{driverCode(season, quickest.driver)}</span>
                            <b className="font-display">{standingTime(standing, quickest.stationary)}</b>
                          </span>
                        ) : null}
                      </td>
                      <td className="w-10 px-2 text-right max-md:hidden">
                        {quickest?.video ? <PitVideo stop={quickest} /> : null}
                      </td>
                    </>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

/** Seconds standing still, in hundredths where DHL measured them. */
const standingTime = (standing: Standing, v: number) => v.toFixed(standing.dhl ? 2 : 1);
const driverCode = (season: SeasonResponse, id: string) =>
  season.drivers.find((d) => d.id === id)?.code ?? id;

/** A box like the standings table's, with a heading and a note under it. */
function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-panel border border-line bg-surface-1 px-2 pt-4 pb-3">
      <h2 className="panel-title mb-2 px-2">{title}</h2>
      <div className="overflow-x-auto">{children}</div>
      {note ? <p className="mt-2 px-2 text-[0.6875rem] text-ink-3">{note}</p> : null}
    </section>
  );
}

/** One of the three quickest stops, as the standings' cards: team colour, photo, logo, the time. */
function PodiumStop({
  q,
  place,
  season,
  photos,
  note,
}: {
  q: Quick;
  place: number;
  season: SeasonResponse;
  photos: (string | undefined)[];
  note?: string;
}) {
  const { t } = useTranslation();
  const d = season.drivers.find((x) => x.id === q.driver);
  const flag = nationalityFlag(d?.nationality, 48);
  const color = season.teams.find((x) => x.id === q.team)?.color;
  return (
    <div
      className="podium-card relative flex h-44 overflow-hidden rounded-panel p-4"
      style={{ '--team': color ?? 'var(--accent)' } as CSSProperties}
      data-testid="pit-podium-card"
    >
      {teamLogo(q.team, season.year) ? (
        <TeamLogo
          id={q.team}
          year={season.year}
          className="logo-fade absolute top-1/2 right-0 h-32 w-72 -translate-y-1/2 object-[35%_50%]"
        />
      ) : null}
      <Photo urls={photos} className="absolute right-0 bottom-0 h-[92%] object-contain object-bottom" />
      <div className="relative flex min-w-0 flex-col">
        <span className="flex items-center gap-2 font-display text-sm font-bold text-white/80">
          P{place}
          {flag ? (
            <img
              src={flag}
              alt={d?.nationality}
              title={d?.nationality}
              loading="lazy"
              className="h-3 w-4.5 rounded-[2px] object-cover ring-1 ring-black/20"
            />
          ) : null}
        </span>
        <Link to={`/drivers/${q.driver}?year=${season.year}`} className="hover:underline">
          <SplitName name={d?.name ?? q.driver} />
        </Link>
        <span className="text-xs text-white/75">
          {shortName(q.name)}
          {q.lap !== undefined ? ` · ${t('pitSeason.lapN', { lap: q.lap })}` : ''}
        </span>
        <span className="relative mt-auto flex items-center gap-2">
          <span className="font-display text-3xl font-extrabold tabular">{q.figure}</span>
          {q.stop?.video ? <PitVideo stop={q.stop} onCard /> : null}
        </span>
        {note ? <span className="text-xs text-white/75">{note}</span> : null}
      </div>
    </div>
  );
}

/** A driver in a table: photo, flag, name and team with its logo, as in the standings. */
function DriverIdentity({
  season,
  id,
  team,
  photos,
  compact = false,
}: {
  season: SeasonResponse;
  id: string;
  team: string;
  photos: (string | undefined)[];
  compact?: boolean;
}) {
  const d = season.drivers.find((x) => x.id === id);
  const name = d?.name ?? id;
  const color = season.teams.find((x) => x.id === team)?.color;
  const flag = nationalityFlag(d?.nationality, 48);
  const [first, ...rest] = name.split(' ');
  return (
    <Link to={`/drivers/${id}?year=${season.year}`} className="group flex min-w-0 items-center gap-3">
      <Headshot urls={photos} name={name} color={color} className={compact ? 'size-8' : 'size-10'} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          {flag && !compact ? (
            <img
              src={flag}
              alt={d?.nationality}
              title={d?.nationality}
              loading="lazy"
              className="h-3 w-4.5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
            />
          ) : null}
          <span className="truncate group-hover:underline">
            {rest.length ? <span className="max-sm:hidden">{first} </span> : null}
            <b className="font-display font-bold uppercase">{rest.length ? rest.join(' ') : first}</b>
          </span>
        </span>
        {compact ? null : (
          <span className="flex items-center gap-1.5 text-xs text-ink-3">
            <TeamMark season={season} id={team} />
            <span className="truncate">{teamName(season, team)}</span>
          </span>
        )}
      </span>
    </Link>
  );
}

/** A team's logo, or its colour where formula1.com has no logo for the season. */
function TeamMark({ season, id }: { season: SeasonResponse; id: string }) {
  return teamLogo(id, season.year) ? (
    <TeamLogo id={id} year={season.year} height={48} className="h-4 w-5 shrink-0" />
  ) : (
    <span
      className="h-3 w-1 shrink-0 rounded-sm"
      style={{ background: season.teams.find((x) => x.id === id)?.color ?? 'var(--ink-3)' }}
    />
  );
}

/** A Grand Prix with the flag of its country, and the lap where it matters. */
function Race({
  season,
  round,
  name,
  lap,
}: {
  season: SeasonResponse;
  round: number;
  name: string;
  lap?: number;
}) {
  const { t } = useTranslation();
  const flag = countryFlag(season.rounds.find((r) => r.round === round)?.country, 40);
  return (
    <span className="flex min-w-0 items-center gap-2">
      {flag ? (
        <img
          src={flag}
          alt=""
          loading="lazy"
          className="h-3 w-4.5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
        />
      ) : null}
      <span className="flex min-w-0 flex-col">
        <Link to={`/results/${season.year}/${round}`} className="truncate underline-offset-2 hover:underline">
          {shortName(name)}
        </Link>
        {lap !== undefined ? (
          <span className="text-xs text-ink-3">{t('pitSeason.lapN', { lap })}</span>
        ) : null}
      </span>
    </span>
  );
}

/** A team in a list of bars: its logo and name, linked to its page. */
function TeamLabel({ season, id }: { season: SeasonResponse; id: string }) {
  return (
    <Link
      to={`/teams/${id}?year=${season.year}`}
      className="flex min-w-0 items-center gap-2 font-semibold hover:underline"
    >
      <TeamMark season={season} id={id} />
      <span className="truncate">{teamName(season, id)}</span>
    </Link>
  );
}

/** Each team's median stop against the race median, either way from the line. */
function LaneTeams({ season, stats }: { season: SeasonResponse; stats: Stats }) {
  const { t } = useTranslation();
  const colorOf = (team: string) => season.teams.find((x) => x.id === team)?.color ?? 'var(--accent)';
  // The bars run either way from the median, scaled to the widest.
  const widest = Math.max(0.01, ...stats.teams.map((x) => Math.abs(x.delta)));
  return (
    <Panel title={t('pitSeason.teams')} note={t('pitSeason.teamsNote')}>
      <ul className="flex flex-col gap-1 px-2" data-testid="pit-season-teams">
        {stats.teams.map((x) => (
          <li
            key={x.id}
            className="grid grid-cols-[8rem_1fr_4.5rem] items-center gap-2 rounded-md py-1.5 text-sm sm:grid-cols-[10rem_1fr_4.5rem_5.5rem]"
          >
            <TeamLabel season={season} id={x.id} />
            <div className="relative h-2 rounded-full bg-surface-3" aria-hidden>
              <span className="absolute -inset-y-1 left-1/2 w-px bg-ink-3" />
              <span
                className="absolute inset-y-0 rounded-full"
                style={{
                  width: `${(Math.abs(x.delta) / widest) * 50}%`,
                  background: colorOf(x.id),
                  ...(x.delta < 0 ? { right: '50%' } : { left: '50%' }),
                }}
              />
            </div>
            <span className="text-right font-display font-bold tabular">{signed(x.delta)}</span>
            <span className="text-right text-xs text-ink-3 tabular max-sm:hidden">
              ±{x.spread.toFixed(2)} · {x.stops}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Time standing in the box, the same on every track: each team's average. */
function StandingTeams({ season, standing }: { season: SeasonResponse; standing: Standing }) {
  const { t } = useTranslation();
  const colorOf = (team: string) => season.teams.find((x) => x.id === team)?.color ?? 'var(--accent)';
  // The bars start a little under the quickest, so tenths of a second show.
  const slowest = Math.max(...standing.teams.map((x) => x.mean));
  const floor = Math.max(0, Math.min(...standing.teams.map((x) => x.mean)) - 0.3);
  return (
    <Panel title={t('pitSeason.standingTeams')} note={t('pitSeason.standingNote')}>
      <ul className="flex flex-col gap-1 px-2" data-testid="pit-standing-teams">
        {standing.teams.map((x) => (
          <li
            key={x.id}
            className="grid grid-cols-[8rem_1fr_3.5rem] items-center gap-2 py-1.5 text-sm sm:grid-cols-[10rem_1fr_3.5rem_6.5rem]"
          >
            <TeamLabel season={season} id={x.id} />
            <div className="h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${((x.mean - floor) / (slowest - floor || 1)) * 100}%`,
                  background: colorOf(x.id),
                }}
              />
            </div>
            <span className="text-right font-display font-bold tabular">{x.mean.toFixed(2)}</span>
            <span className="text-right text-xs text-ink-3 tabular max-sm:hidden">
              {t('pitSeason.bestSlow', { best: standingTime(standing, x.best.stationary), count: x.slow })}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** A play button for DHL's video of a stop, played in a dialog. */
function PitVideo({ stop, onCard = false }: { stop: StandingStop; onCard?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const title = `${shortName(stop.name)} · ${stop.stationary.toFixed(2)} s`;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          onCard
            ? 'inline-grid size-8 place-items-center rounded-full bg-white text-black shadow-md hover:bg-white/85'
            : 'inline-grid size-7 place-items-center rounded-full bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink-1'
        }
        aria-label={t('pitSeason.video')}
        title={t('pitSeason.video')}
        data-testid="pit-video"
      >
        <Play size={onCard ? 14 : 12} fill="currentColor" />
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label={title}
            className="w-full max-w-3xl overflow-hidden rounded-dialog border border-line bg-surface-1 text-ink-1 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            data-testid="pit-video-dialog"
          >
            <div className="flex items-center gap-2 px-4 py-2">
              <h2 className="font-semibold">{title}</h2>
              <button
                type="button"
                className="ml-auto text-ink-3 hover:text-ink-1"
                onClick={() => setOpen(false)}
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>
            </div>
            <video
              src={stop.video!.url}
              poster={stop.video!.poster}
              controls
              autoPlay
              playsInline
              className="aspect-video w-full bg-black"
            />
            <p className="px-4 py-2 text-[0.6875rem] text-ink-3">
              <a
                href={DHL_AWARD}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-2 hover:underline"
              >
                {t('pitSeason.videoCredit')}
              </a>
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
