import { formatLapTime, selectStints, type DriverRow } from '@gapline/core';
import { GitCompareArrows } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { teamCar, teamIdFromName } from '../../lib/data/f1media';
import { useLayout } from '../../lib/ui/layout';
import { teamFacts } from '../../lib/data/teamfacts';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { LineChart } from '../charts/LineChart';
import { PitStops } from '../panels/PitStops';
import { TeamCar, TeamFactsList } from '../profile/parts';
import { TeamRadio } from '../panels/TeamRadio';
import { Telemetry } from '../panels/Telemetry';
import { TyreBadge } from '../ui/TyreBadge';

/**
 * Everything about one driver: key figures, comparison, lap times, stints, pit stops, telemetry and
 * radio. Shown in the driver drawer and the driver panel; `onLapCompare` runs after the lap
 * comparison was opened (the drawer closes itself).
 */
export function DriverDetails({
  row,
  rows,
  onLapCompare,
}: {
  row: DriverRow;
  rows: DriverRow[];
  onLapCompare?: () => void;
}) {
  const { t } = useTranslation();
  const compare = useUi((s) => s.compare);
  const setCompare = useUi((s) => s.setCompare);
  const requestLapCompare = useUi((s) => s.requestLapCompare);
  const capabilities = useSession((s) => s.capabilities);
  const state = useSession((s) => s.state);
  const stints = useMemo(() => selectStints(state), [state]);
  const laps = state.derived.laps[row.num] ?? [];
  // The team's car and facts for the session's season.
  const year = Number(state.topics.SessionInfo?.StartDate?.slice(0, 4)) || new Date().getFullYear();
  const team = teamIdFromName(row.team);
  const car = team ? teamCar(team, year) : undefined;
  const facts = team ? teamFacts(team, year) : undefined;

  return (
    <>
      <dl className="grid grid-cols-4 text-sm">
        <Stat label={t('drawer.position')}>{row.position ?? '–'}</Stat>
        <Stat label={t('tower.gap')}>
          {row.position === 1 ? t('tower.leader') : (row.gapToLeader ?? row.timeDiffToFastest ?? '–')}
        </Stat>
        <Stat label={t('tower.last')}>{row.lastLap.value ?? '–'}</Stat>
        <Stat label={t('tower.best')}>{row.bestLap.value ?? '–'}</Stat>
        <Stat label={t('tower.laps')}>{row.laps}</Stat>
        <Stat label={t('tower.pits')}>{row.pitStops}</Stat>
        <Stat label={t('tower.tyre')}>
          {row.tyre.compound ? (
            <span className="inline-flex items-center gap-1">
              <TyreBadge compound={row.tyre.compound} size={16} /> {row.tyre.age}
            </span>
          ) : (
            '–'
          )}
        </Stat>
        <Stat label={t('drawer.grid')}>{row.gridPos ?? '–'}</Stat>
      </dl>

      <Section title={t('drawer.compare')}>
        <select
          value={compare ?? ''}
          onChange={(e) => setCompare(e.target.value || undefined)}
          className="w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-sm"
        >
          <option value="">{t('drawer.noCompare')}</option>
          {rows
            .filter((r) => r.num !== row.num)
            .map((r) => (
              <option key={r.num} value={r.num}>
                {r.tla} – {r.name}
              </option>
            ))}
        </select>
        {capabilities?.carData ? (
          <button
            type="button"
            onClick={() => {
              requestLapCompare(row.num, compare);
              useLayout.getState().showPanel('lapCompare', 22);
              onLapCompare?.();
              // Wait for the grid to render the panel before scrolling to it.
              setTimeout(
                () => document.querySelector('[data-testid=lap-compare]')?.scrollIntoView({ block: 'start' }),
                100,
              );
            }}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-surface-2 px-2.5 py-1 text-sm hover:bg-surface-3"
            data-testid="drawer-lap-compare"
          >
            <GitCompareArrows size={14} />
            {t('compare.fromDrawer')}
          </button>
        ) : null}
      </Section>

      <Section title={t('charts.laps')}>
        {laps.some((l) => l.time) ? (
          <LineChart
            ariaLabel={t('charts.laps')}
            series={[
              {
                id: row.num,
                label: row.tla,
                color: row.color,
                points: laps
                  .filter((l) => l.time && !l.pitIn && !l.pitOut && l.lap > 1)
                  .map((l) => ({ x: l.lap, y: l.time! / 1000 })),
              },
            ]}
            yFormat={(v) => formatLapTime(v * 1000, 1)}
            xTitle={t('charts.lap')}
            height={160}
          />
        ) : (
          <p className="text-sm text-ink-3">{t('charts.noLaps')}</p>
        )}
      </Section>

      <Section title={t('drawer.stints')}>
        <ul className="flex flex-col gap-1 text-sm">
          {(stints[row.num] ?? []).map((s, i) => (
            <li key={i} className="flex items-center gap-2">
              <TyreBadge compound={s.compound} size={16} />
              <span>{t(`tyre.${s.compound.toLowerCase()}`, { defaultValue: s.compound })}</span>
              <span className="text-ink-3 tabular">
                {t('tyres.laps', { from: s.startLap, to: Math.max(s.endLap, s.startLap) })}
              </span>
              {s.isNew ? null : <span className="text-xs text-ink-3">{t('tyres.used')}</span>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('panels.pits')}>
        <PitStops driver={row.num} />
      </Section>

      <Section title={t('panels.telemetry')}>
        <Telemetry driver={row.num} />
      </Section>

      <Section title={t('panels.radio')}>
        <div className="max-h-64">
          <TeamRadio driver={row.num} />
        </div>
      </Section>

      {team && (car || facts) ? (
        <Section title={row.team}>
          <div data-testid="drawer-team">
            {car ? <TeamCar id={team} year={year} width={800} className="mb-3 w-full" /> : null}
            {facts ? <TeamFactsList facts={facts} compact /> : null}
          </div>
        </Section>
      ) : null}
    </>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-line px-3 py-2 not-nth-[4n]:border-r nth-[-n+4]:border-b">
      <dt className="text-[0.625rem] font-medium tracking-wide text-ink-3 uppercase">{label}</dt>
      <dd className="font-semibold tabular">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line p-3">
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">{title}</h3>
      {children}
    </section>
  );
}
