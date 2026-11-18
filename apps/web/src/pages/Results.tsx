// One weekend's results: the weekend as a red hero (round, flag, circuit), the top three as cards
// in their team's colour, then the full classification with photos, flags and team logos.

import type { ResultRow } from '@gapline/core';
import { Play } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { CircuitOutline } from '../components/map/CircuitOutline';
import { PillLink } from '../components/ui/PageSection';
import { DriverCard } from '../components/profile/cards';
import { DriverIdentity } from '../components/profile/identity';
import { useResults, useSchedule, useSeason } from '../lib/data/api';
import { countryFlag } from '../lib/data/f1media';
import { formatDate } from '../lib/ui/format';
import { usePhotos } from '../lib/data/photos';

type Tab = 'race' | 'sprint' | 'qualifying';

const bestQuali = (r: ResultRow) => r.q3 ?? r.q2 ?? r.q1;

export function Results() {
  const { t } = useTranslation();
  const { year: yearParam = '', round: roundParam = '' } = useParams();
  const year = Number(yearParam);
  const round = Number(roundParam);
  const { data, isLoading, error } = useResults(year, round);
  const season = useSeason(year).data;
  const scheduled = useSchedule(year).data?.rounds.find((r) => r.round === round);
  const photos = usePhotos(year, season);
  const [tab, setTab] = useState<Tab>('race');
  const tabs = (['race', 'sprint', 'qualifying'] as Tab[]).filter((x) => !data || data[x].length > 0);
  const active = tabs.includes(tab) ? tab : (tabs[0] ?? 'race');
  const rows = data?.[active] ?? [];
  const country = scheduled?.country ?? season?.rounds.find((r) => r.round === round)?.country;
  const flag = countryFlag(country, 80);
  const nationality = (id?: string) => season?.drivers.find((d) => d.id === id)?.nationality;

  return (
    <div className="page flex flex-col gap-4">
      <section
        className="podium-card relative overflow-hidden rounded-panel p-5 md:p-6"
        style={{ '--team': 'var(--accent)' } as CSSProperties}
        data-testid="results-hero"
      >
        {scheduled?.outline?.length ? (
          <CircuitOutline
            points={scheduled.outline}
            className="absolute top-1/2 right-6 size-36 -translate-y-1/2 text-white opacity-25 max-sm:hidden"
          />
        ) : null}
        <div className="relative flex flex-col gap-2 sm:pr-44">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span className="hero-badge rounded border border-white/60 px-1.5 font-display text-xs leading-5">
              R{data?.round ?? round}
            </span>
            {flag ? (
              <img src={flag} alt="" className="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/20" />
            ) : null}
            <span className="text-white/85">{data ? formatDate(data.date) : null}</span>
          </div>
          <h1 className="font-display text-3xl leading-none font-extrabold md:text-4xl">
            {data ? `${data.name} ${data.year}` : isLoading ? t('common.loading') : `${year} · ${round}`}
          </h1>
          {data ? (
            <p className="text-white/85">
              {t('replays.round', { round: data.round })} · {data.circuit}
            </p>
          ) : null}
          {data ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <PillLink to={`/replays?year=${data.year}`} light primary>
                <Play size={14} /> {t('results.replay')}
              </PillLink>
              <PillLink to={`/season?year=${data.year}`} light>
                {t('season.title')}
              </PillLink>
            </div>
          ) : null}
        </div>
      </section>
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {data ? (
        <>
          <div className="seg flex border-b border-line text-sm md:text-base" role="group">
            {tabs.map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={active === x}
                onClick={() => setTab(x)}
                className="py-2.5"
              >
                {t(`results.${x}`)}
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="text-ink-3">{t('results.none')}</p>
          ) : (
            <>
              <ol className="grid gap-3 sm:grid-cols-3" data-testid="results-podium">
                {rows.slice(0, 3).map((r, i) => (
                  <li key={r.number + r.position}>
                    <DriverCard
                      to={r.driverId ? `/drivers/${r.driverId}?year=${year}` : '#'}
                      name={r.name}
                      teamId={r.teamId}
                      teamName={r.team}
                      year={year}
                      color={r.color}
                      number={r.number}
                      nationality={nationality(r.driverId)}
                      position={Number(r.position) || i + 1}
                      points={r.points ?? 0}
                      photos={r.driverId ? photos(r.driverId, 320) : []}
                      eager
                      stat={
                        active === 'qualifying' ? (
                          (bestQuali(r) ?? '')
                        ) : (
                          <span className="flex items-baseline gap-2">
                            <span>{r.time ?? r.status}</span>
                            {r.points ? (
                              <span className="text-xs font-semibold text-white/75">
                                {r.points} {t('home.pts')}
                              </span>
                            ) : null}
                          </span>
                        )
                      }
                      className="h-44"
                    />
                  </li>
                ))}
              </ol>
              <div className="overflow-x-auto rounded-panel border border-line bg-surface-1 px-2">
                <table className="f1-table w-full text-sm tabular" data-testid="results">
                  <thead>
                    <tr>
                      <th className="w-10 px-3 text-right">{t('tower.pos')}</th>
                      <th className="px-2 text-left">{t('tower.driver')}</th>
                      {active === 'qualifying' ? (
                        <>
                          <th className="px-2 text-right">Q1</th>
                          <th className="px-2 text-right">Q2</th>
                          <th className="px-3 text-right">Q3</th>
                        </>
                      ) : (
                        <>
                          <th className="px-2 text-right max-sm:hidden">{t('results.grid')}</th>
                          <th className="px-2 text-right max-sm:hidden">{t('tower.laps')}</th>
                          <th className="px-2 text-right">{t('results.time')}</th>
                          <th className="px-2 text-right max-md:hidden">{t('results.fastest')}</th>
                          <th className="px-3 text-right">{t('standings.points')}</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <Row
                        key={r.number + r.position}
                        r={r}
                        year={year}
                        quali={active === 'qualifying'}
                        nationality={nationality(r.driverId)}
                        photos={r.driverId ? photos(r.driverId, 120) : []}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

function Row({
  r,
  year,
  quali,
  nationality,
  photos,
}: {
  r: ResultRow;
  year: number;
  quali: boolean;
  nationality?: string;
  photos: (string | undefined)[];
}) {
  const finished = r.status === 'Finished' || /^\+\d+ Laps?$/.test(r.status) || /Lapped/.test(r.status);
  const identity = (
    <DriverIdentity
      row={{ name: r.name, nationality, teamId: r.teamId, team: r.team, color: r.color }}
      year={year}
      photos={photos}
      extra={<span className="font-display font-bold text-ink-2">{r.number}</span>}
    />
  );
  return (
    <tr className="hover:bg-surface-2/60">
      <td className="px-3 text-right font-display text-base font-bold">{r.position}</td>
      <td className="px-2">
        {r.driverId ? (
          <Link
            to={`/drivers/${r.driverId}?year=${year}`}
            className="group block min-w-0"
            aria-label={r.name}
          >
            {identity}
          </Link>
        ) : (
          identity
        )}
      </td>
      {quali ? (
        <>
          <td className="px-2 text-right text-ink-2">{r.q1 ?? ''}</td>
          <td className="px-2 text-right text-ink-2">{r.q2 ?? ''}</td>
          <td className="px-3 text-right font-semibold">{r.q3 ?? ''}</td>
        </>
      ) : (
        <>
          <td className="px-2 text-right text-ink-2 max-sm:hidden">{r.grid ?? '–'}</td>
          <td className="px-2 text-right text-ink-2 max-sm:hidden">{r.laps}</td>
          <td className={`px-2 text-right ${finished ? '' : 'text-ink-3'}`}>{r.time ?? r.status}</td>
          <td
            className={`px-2 text-right max-md:hidden ${r.fastestLapRank === 1 ? 'font-semibold text-t-purple' : 'text-ink-2'}`}
          >
            {r.fastestLap ?? ''}
          </td>
          <td className="px-3 text-right font-display text-base font-bold">{r.points || ''}</td>
        </>
      )}
    </tr>
  );
}
