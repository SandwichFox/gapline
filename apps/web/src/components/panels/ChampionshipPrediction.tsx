import { teamColor } from '@gapline/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session/store';
import { Chip, Empty } from '../ui/Panel';

export function ChampionshipPrediction() {
  const { t } = useTranslation();
  const prediction = useSession((s) => s.state.topics.ChampionshipPrediction);
  const drivers = useSession((s) => s.state.topics.DriverList);
  const [tab, setTab] = useState<'drivers' | 'teams'>('drivers');

  if (!prediction) return <Empty>{t('championship.unavailable')}</Empty>;

  const list =
    tab === 'drivers'
      ? Object.values(prediction.Drivers ?? {}).map((d) => {
          const info = drivers?.[d.RacingNumber ?? ''];
          return {
            key: d.RacingNumber ?? '',
            name: info?.Tla ?? d.RacingNumber ?? '',
            color: teamColor(info?.TeamColour),
            ...d,
          };
        })
      : Object.values(prediction.Teams ?? {}).map((d) => {
          const info = Object.values(drivers ?? {}).find((x) => x.TeamName === d.TeamName);
          return { key: d.TeamName ?? '', name: d.TeamName ?? '', color: teamColor(info?.TeamColour), ...d };
        });
  list.sort((a, b) => (a.PredictedPosition ?? 99) - (b.PredictedPosition ?? 99));

  return (
    <div className="flex h-full flex-col">
      <div className="flex gap-1 border-b border-line px-2 py-1.5">
        <Chip active={tab === 'drivers'} onClick={() => setTab('drivers')}>
          {t('championship.drivers')}
        </Chip>
        <Chip active={tab === 'teams'} onClick={() => setTab('teams')}>
          {t('championship.teams')}
        </Chip>
      </div>
      <ol className="scroll-thin min-h-0 flex-1 overflow-auto text-[0.8125rem] tabular">
        {list.map((d) => {
          const moved = (d.CurrentPosition ?? 0) - (d.PredictedPosition ?? 0);
          const gained = (d.PredictedPoints ?? 0) - (d.CurrentPoints ?? 0);
          return (
            <li key={d.key} className="flex items-center gap-2 border-b border-line/50 px-3 py-1">
              <span className="w-5 text-right font-bold">{d.PredictedPosition}</span>
              <span className="w-5 text-[0.6875rem]">
                {moved > 0 ? (
                  <span className="text-t-green">▲{moved}</span>
                ) : moved < 0 ? (
                  <span className="text-s-critical">▼{-moved}</span>
                ) : null}
              </span>
              <span className="h-3.5 w-1 rounded-sm" style={{ background: d.color }} />
              <span className="min-w-0 flex-1 truncate font-semibold">{d.name}</span>
              <span className="text-ink-2">{d.PredictedPoints}</span>
              <span className="w-10 text-right text-xs text-t-green">{gained > 0 ? `+${gained}` : ''}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
