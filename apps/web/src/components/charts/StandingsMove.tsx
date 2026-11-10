// Places gained or lost in the championship since the round before (standings page, Home).

import { standingsProgression, type SeasonResponse, type StandingsBy } from '@gapline/core';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Places gained since the round before by driver or team id, where the season's results reach the
 * round the official standings are after.
 */
export function useStandingMoves(
  season: SeasonResponse | undefined,
  by: StandingsBy,
  round: number | undefined,
): Map<string, number> {
  return useMemo(() => {
    const p = season ? standingsProgression(season, by) : undefined;
    const out = new Map<string, number>();
    if (!p || p.rounds.length < 2 || p.rounds.at(-1) !== round) return out;
    for (const id of p.ids) {
      const [before, now] = p.positions[id]!.slice(-2);
      if (before !== undefined && now !== undefined) out.set(id, before - now);
    }
    return out;
  }, [season, by, round]);
}

/** Places gained (up) or lost (down) since the round before. */
export function Move({ value }: { value?: number }) {
  const { t } = useTranslation();
  if (value === undefined) return null;
  if (!value)
    return (
      <span className="block text-center text-ink-3" aria-label={t('standings.same')}>
        –
      </span>
    );
  const up = value > 0;
  const n = Math.abs(value);
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-xs font-semibold ${up ? 'text-s-good' : 'text-s-critical'}`}
      title={t(up ? 'standings.up' : 'standings.down', { count: n })}
      aria-label={t(up ? 'standings.up' : 'standings.down', { count: n })}
      data-testid="standings-move"
    >
      {up ? <ChevronUp size={14} strokeWidth={2.5} /> : <ChevronDown size={14} strokeWidth={2.5} />}
      {n}
    </span>
  );
}
