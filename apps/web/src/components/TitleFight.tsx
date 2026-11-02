// The championship fight on the standings page: decided or not, who can still win it with the
// points left, and what the leader needs to clinch it at the next race.

import {
  pointsLeft,
  RACE_POINTS,
  SPRINT_POINTS,
  titleEntries,
  titleFight,
  type ScheduleResponse,
  type StandingsResponse,
} from '@gapline/core';
import { Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const surname = (name: string) => name.split(' ').pop() ?? name;

export function TitleFight({
  standings,
  schedule,
}: {
  standings: StandingsResponse;
  schedule: ScheduleResponse;
}) {
  const { t } = useTranslation();
  if (!standings.round || !standings.drivers.length) return null;
  const left = pointsLeft(schedule.rounds, standings.round);
  const drivers = titleFight(titleEntries(standings.drivers), left);
  // A team scores with both cars: 25 + 18 in a race, 8 + 7 in a sprint.
  const teams = titleFight(
    titleEntries(standings.constructors),
    left,
    RACE_POINTS[0]! + RACE_POINTS[1]!,
    SPRINT_POINTS[0]! + SPRINT_POINTS[1]!,
  );
  const nextRound = schedule.rounds.find((r) => r.round === standings.round! + 1);
  const leader = drivers.contenders[0];
  const place = (p: number) => (p === 11 ? t('title.outOfPoints') : t('title.place', { place: p }));
  return (
    <section className="mb-4 rounded-panel border border-line bg-surface-1 p-4" data-testid="title-fight">
      <h2 className="panel-title">{t('title.heading')}</h2>
      <p className="mb-3 text-xs text-ink-3">
        {t(left.sprints ? 'title.left' : 'title.leftRaces', {
          races: left.races,
          sprints: left.sprints,
          points: drivers.available,
        })}
      </p>
      {drivers.champion ? (
        <p className="flex items-center gap-2 text-lg font-semibold" data-testid="title-champion">
          <Trophy size={20} className="text-[#d4a72c]" />
          {t('title.champion', { name: drivers.champion.name })}
          <span className="text-sm font-normal text-ink-3">
            {t('title.uncatchable', {
              lead: drivers.champion.points - (standings.drivers[1]?.points ?? 0),
              points: drivers.available,
            })}
          </span>
        </p>
      ) : (
        <>
          <ol className="flex flex-col gap-1.5 text-sm" data-testid="title-contenders">
            {drivers.contenders.map((c) => (
              <li key={c.name} className="flex items-center gap-2">
                <span className="h-4 w-1 rounded-sm" style={{ background: c.color ?? 'var(--ink-3)' }} />
                <b className="w-32 truncate">{c.name}</b>
                <span className="w-14 text-right tabular">{c.points}</span>
                <span className="text-ink-3">
                  {c.behind ? t('title.behind', { points: c.behind, max: c.max }) : t('title.leads')}
                </span>
              </li>
            ))}
          </ol>
          {drivers.next && leader && nextRound ? (
            <div className="mt-3 border-t border-line pt-3 text-sm" data-testid="title-next">
              <p className="mb-1 font-medium">
                {t('title.clinchAt', { name: surname(leader.name), round: nextRound.name })}
              </p>
              <ul className="flex flex-col gap-0.5 text-ink-2">
                {drivers.next.cases.map((c) => (
                  <li key={c.place}>
                    <b>{place(c.place)}</b>:{' '}
                    {c.rivals.every((r) => r.worst === 1)
                      ? t('title.whatever')
                      : c.rivals
                          .filter((r) => r.worst > 1)
                          .map((r) => t('title.rivalAtBest', { code: r.code, place: place(r.worst) }))
                          .join(', ')}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-ink-3">{t('title.countback')}</p>
            </div>
          ) : null}
        </>
      )}
      {teams.contenders.length ? (
        <p className="mt-3 border-t border-line pt-3 text-sm text-ink-2" data-testid="title-teams">
          <b>{t('standings.constructors')}:</b>{' '}
          {teams.champion
            ? t('title.teamChampion', { name: teams.champion.name })
            : t('title.teamsOpen', { names: teams.contenders.map((c) => c.name).join(', ') })}
        </p>
      ) : null}
    </section>
  );
}
