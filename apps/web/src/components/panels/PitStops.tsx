import { formatLapTime, pitStopStats, selectDriverRows, type DriverRow, type PitStat } from '@gapline/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTimeOfDay } from '../../lib/ui/format';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { HeadTabs, TeamBar, useHeadSlot } from '../ui/HeadTabs';
import { Chip, Empty, InPanelHead } from '../ui/Panel';
import { TyreBadge } from '../ui/TyreBadge';
import { LiveFace } from '../driver/LiveFace';

const seconds = (ms: number | undefined, digits = 1) => (ms === undefined ? '–' : formatLapTime(ms, digits));

export function PitStops({ driver }: { driver?: string }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const timeZone = useSettings((s) => s.timeZone);
  const select = useUi((s) => s.select);
  const [teams, setTeams] = useState(false);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const pitStops = state.derived.pitStops;
  // Averages over the field; a single driver's list (driver drawer) doesn't need them.
  const stats = useMemo(() => {
    if (driver) return undefined;
    const team = new Map(rows.map((r) => [r.num, r.team]));
    return pitStopStats(pitStops, (num) => team.get(num) || undefined);
  }, [driver, rows, pitStops]);
  const stops = Object.entries(pitStops)
    .filter(([num]) => !driver || num === driver)
    .flatMap(([num, list]) => list.map((p) => ({ num, ...p })))
    .sort((a, b) => b.inT - a.inT);
  const fastest = Math.min(...stops.map((s) => s.laneMs ?? Infinity));
  const fastestStop = Math.min(...stops.map((s) => s.stopMs ?? Infinity));
  // The Broadcast design switches between the stops and the teams with tabs in the header.
  const head = useHeadSlot();
  const tabs = head && stats;

  if (!stops.length) return <Empty>{t('pits.empty')}</Empty>;
  return (
    <div className="flex min-h-full flex-col">
      {tabs ? (
        <InPanelHead head={head}>
          <HeadTabs
            label={t('panels.pits')}
            items={[
              ['stops', t('pits.stops')],
              ['teams', t('pits.byTeam')],
            ]}
            value={teams ? 'teams' : 'stops'}
            onChange={(v) => setTeams(v === 'teams')}
            testId={(v) => `pit-tab-${v}`}
          />
        </InPanelHead>
      ) : null}
      {teams && stats ? (
        <TeamTable stats={stats.byTeam} rows={rows} />
      ) : (
        <table className="w-full text-[0.8125rem] tabular" data-testid="pit-stops">
          <thead className="sticky top-0 bg-surface-1 text-[0.625rem] tracking-wide text-ink-3 uppercase">
            <tr>
              <th className="px-3 py-1.5 text-left font-semibold">{t('pits.driver')}</th>
              <th className="px-2 text-right font-semibold">{t('pits.lap')}</th>
              <th className="px-2 text-right font-semibold">{t('pits.lane')}</th>
              <th className="px-2 text-right font-semibold">{t('pits.stop')}</th>
              <th className="px-2 text-left font-semibold">{t('pits.tyres')}</th>
              <th className="px-3 text-right font-semibold">{t('pits.time')}</th>
            </tr>
          </thead>
          <tbody>
            {stops.map((s) => {
              const r = byNum.get(s.num);
              return (
                <tr
                  key={`${s.num}-${s.inT}`}
                  className="cursor-pointer border-t border-line/50 hover:bg-surface-2"
                  onClick={() => select(s.num)}
                >
                  <td className="px-3 py-1">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <TeamBar color={r?.color} />
                      <LiveFace row={r} />
                      {r?.tla ?? s.num}
                    </span>
                  </td>
                  <td className="px-2 text-right">{s.lap || '–'}</td>
                  <td
                    className={`px-2 text-right ${s.laneMs === fastest ? 'font-semibold text-t-purple' : ''}`}
                  >
                    {s.laneMs ? formatLapTime(s.laneMs, 1) : s.outT === undefined ? t('pits.inLane') : '–'}
                  </td>
                  <td
                    className={`px-2 text-right ${s.stopMs === fastestStop ? 'font-semibold text-t-purple' : ''}`}
                    data-testid={s.stopMs === fastestStop ? 'pit-fastest-stop' : undefined}
                  >
                    {s.stopMs ? formatLapTime(s.stopMs, 1) : '–'}
                  </td>
                  <td className="px-2">
                    <span className="inline-flex items-center gap-1">
                      {s.compoundBefore ? <TyreBadge compound={s.compoundBefore} size={15} /> : null}
                      {s.compoundAfter ? (
                        <>
                          <span className="text-ink-3">→</span>
                          <TyreBadge compound={s.compoundAfter} size={15} />
                        </>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-3 text-right text-xs text-ink-3">
                    {formatTimeOfDay(s.inT, timeZone, state.topics.SessionInfo?.GmtOffset, false)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {stats ? (
        <div
          data-testid="pit-avg"
          title={t('pits.avgTitle')}
          className="sticky bottom-0 mt-auto flex items-center gap-4 border-t border-line bg-surface-1 px-3 py-1.5 text-xs tabular"
        >
          <span>
            <span className="text-ink-3">{t('pits.laneAvg')}</span>{' '}
            <span className="font-semibold" data-testid="pit-lane-avg">
              {seconds(stats.overall.laneAvgMs)}
            </span>
          </span>
          <span>
            <span className="text-ink-3">{t('pits.stopAvg')}</span>{' '}
            <span className="font-semibold" data-testid="pit-stop-avg">
              {seconds(stats.overall.stopAvgMs, 2)}
            </span>
          </span>
          {tabs ? null : (
            <span className="ml-auto">
              <Chip active={teams} onClick={() => setTeams(!teams)}>
                {t('pits.byTeam')}
              </Chip>
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

function TeamTable({ stats, rows }: { stats: Record<string, PitStat>; rows: DriverRow[] }) {
  const { t } = useTranslation();
  const color = new Map(rows.map((r) => [r.team, r.color]));
  const order = Object.entries(stats).sort(
    ([, a], [, b]) =>
      (a.stopAvgMs ?? Infinity) - (b.stopAvgMs ?? Infinity) ||
      (a.laneAvgMs ?? Infinity) - (b.laneAvgMs ?? Infinity),
  );
  return (
    <table className="w-full text-[0.8125rem] whitespace-nowrap tabular" data-testid="pit-teams">
      <thead className="sticky top-0 bg-surface-1 text-[0.625rem] tracking-wide text-ink-3 uppercase">
        <tr>
          <th className="px-3 py-1.5 text-left font-semibold">{t('pits.team')}</th>
          <th className="px-2 text-right font-semibold">{t('pits.stops')}</th>
          <th className="px-2 text-right font-semibold">{t('pits.laneAvg')}</th>
          <th className="px-2 text-right font-semibold">{t('pits.stopAvg')}</th>
          <th className="px-3 text-right font-semibold">{t('pits.best')}</th>
        </tr>
      </thead>
      <tbody>
        {order.map(([team, s]) => (
          <tr key={team} className="border-t border-line/50">
            <td className="px-3 py-1">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="h-3.5 w-1 rounded-sm" style={{ background: color.get(team) }} />
                {team}
              </span>
            </td>
            <td className="px-2 text-right">{Math.max(s.n, s.stopN)}</td>
            <td className="px-2 text-right">{seconds(s.laneAvgMs)}</td>
            <td className="px-2 text-right">{seconds(s.stopAvgMs, 2)}</td>
            <td className="px-3 text-right">{seconds(s.stopBestMs)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
