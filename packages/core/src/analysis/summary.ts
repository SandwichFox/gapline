// A session in one page once it is over: the result (a race's with the time penalties still open
// added), the fastest lap, each car's tyres, the penalties, who moved most in a race, and the
// last team radio. Built from the session's final state.

import { selectDriverRows, selectRaceControl, selectStints, selectTeamRadio } from '../state/selectors';
import { isQualiLike, isRaceLike, kindOfInfo } from '../state/session';
import type { F1State } from '../state/state';
import { classifyWithPenalties, parsePenalty, selectPenalties } from '../strategy/penalties';
import { formatLapTime, parseLapTime } from '../state/time';

export interface SummaryCar {
  num: string;
  tla: string;
  name: string;
  team: string;
  color: string;
}

export interface SummaryRow extends SummaryCar {
  /** The classified place; none for a car out of the race. */
  position?: number;
  /** A race's gap to the winner ("+5.123", "+1 lap"), or the best time elsewhere. */
  result: string;
  /** Outside races: the gap to the fastest, or to the part's cut-off for cars knocked out in qualifying. */
  gap?: string;
  /** In qualifying: best time in each part (Q1–Q3 or SQ1–SQ3). */
  quali?: (string | undefined)[];
  /** In qualifying: which part (1 = Q1, 2 = Q2) the car was knocked out in. */
  knockedOutIn?: 1 | 2;
  stops?: number;
  retired: boolean;
  /** Time penalties still open at the end, added to a race's result (ms). */
  penaltyMs: number;
}

export interface QualiPartSummary {
  /** 1–3 for Q1–Q3 (or SQ1–SQ3). */
  part: 1 | 2 | 3;
  /** Fastest car and time in this part. */
  fastest?: SummaryCar & { time: string };
  /** Cars that go through to the next part (Q1 and Q2). */
  advance?: number;
  /** Last car through to the next part and its time (Q1 and Q2). */
  cutoff?: SummaryCar & { position: number; time: string };
  /** First car eliminated in this part, its time, and how much it missed the cut by. */
  firstOut?: SummaryCar & { position: number; time: string; gap: string };
}

export interface SessionSummary {
  kind: 'race' | 'quali' | 'practice';
  /** Whether time penalties still open moved the race's order. */
  penaltiesApplied: boolean;
  result: SummaryRow[];
  fastest?: SummaryCar & { time: string; lap?: number };
  /** Qualifying progression (Q1–Q3): fastest in each part and cut-off margins. */
  qualiParts?: QualiPartSummary[];
  /** A race's tyres: each car's stints, in classified order. */
  strategies: (SummaryCar & { stints: { compound: string; laps: number }[] })[];
  penalties: (SummaryCar & { penalty: string; reason?: string; served: boolean })[];
  /** A race's biggest movers from the grid, up and down. */
  movers: {
    up: (SummaryCar & { from: number; to: number })[];
    down: (SummaryCar & { from: number; to: number })[];
  };
  /** The last team radio clips (full paths on F1's static host), newest last. */
  radio: (SummaryCar & { path: string })[];
}

const RADIO = 6;

export function summarizeSession(state: F1State): SessionSummary {
  const info = state.topics.SessionInfo;
  const sk = kindOfInfo(info);
  const kind = isRaceLike(sk) ? 'race' : isQualiLike(sk) ? 'quali' : 'practice';
  const rows = selectDriverRows(state);
  const car = (num: string): SummaryCar => {
    const r = rows.find((x) => x.num === num);
    const d = state.topics.DriverList?.[num];
    return {
      num,
      tla: r?.tla ?? d?.Tla ?? num,
      name: d?.FullName ?? r?.name ?? num,
      team: r?.team ?? d?.TeamName ?? '',
      color: r?.color ?? '#888888',
    };
  };
  const penaltiesOpen = selectPenalties(state);

  let result: SummaryRow[];
  let penaltiesApplied = false;
  let qualiParts: QualiPartSummary[] | undefined;
  if (kind === 'race') {
    const classified = classifyWithPenalties(rows, penaltiesOpen);
    penaltiesApplied = classified.some((c) => c.penaltyMs > 0);
    result = classified.map((c, i) => ({
      ...car(c.row.num),
      position: c.row.retired ? undefined : i + 1,
      result: c.row.retired
        ? 'DNF'
        : i === 0
          ? `${c.row.laps} laps`
          : c.gap
            ? 'laps' in c.gap
              ? `+${c.gap.laps} ${c.gap.laps === 1 ? 'lap' : 'laps'}`
              : `+${(c.gap.ms / 1000).toFixed(3)}`
            : '',
      stops: c.row.pitStops,
      retired: c.row.retired,
      penaltyMs: c.penaltyMs,
    }));
  } else {
    const placed = rows.filter((r) => r.position !== undefined).sort((a, b) => a.position! - b.position!);
    const hasQualiParts = kind === 'quali' && placed.some((r) => r.qualiTimes.some(Boolean));
    const noEntries = state.topics.TimingData?.NoEntries;
    const q2Cut = hasQualiParts
      ? (noEntries?.[1] ?? placed.filter((r) => Boolean(r.qualiTimes[1])).length)
      : 0;
    const q3Cut = hasQualiParts
      ? (noEntries?.[2] ?? placed.filter((r) => Boolean(r.qualiTimes[2])).length)
      : 0;

    if (hasQualiParts) {
      const parts: QualiPartSummary[] = [];
      for (const p of [1, 2, 3] as const) {
        const idx = p - 1;
        const inPart = placed
          .map((r) => ({ r, t: r.qualiTimes[idx], ms: parseLapTime(r.qualiTimes[idx]) }))
          .filter((x): x is { r: (typeof placed)[number]; t: string; ms: number } => x.ms !== undefined)
          .sort((a, b) => a.ms - b.ms || (a.r.position ?? 99) - (b.r.position ?? 99));
        if (!inPart.length) continue;
        const top = inPart[0]!;
        const advance = p === 1 ? q2Cut : p === 2 ? q3Cut : undefined;
        const cut = advance && advance > 0 ? inPart[advance - 1] : undefined;
        const out = advance && advance > 0 ? inPart[advance] : undefined;
        parts.push({
          part: p,
          fastest: { ...car(top.r.num), time: top.t },
          advance: advance && advance > 0 ? advance : undefined,
          cutoff: cut ? { ...car(cut.r.num), position: advance!, time: cut.t } : undefined,
          firstOut:
            cut && out
              ? {
                  ...car(out.r.num),
                  position: advance! + 1,
                  time: out.t,
                  gap: `+${formatLapTime(out.ms - cut.ms)}`,
                }
              : undefined,
        });
      }
      if (parts.length) qualiParts = parts;
    }

    const q1CutMs = parseLapTime(qualiParts?.find((p) => p.part === 1)?.cutoff?.time);
    const q2CutMs = parseLapTime(qualiParts?.find((p) => p.part === 2)?.cutoff?.time);
    const time = (r: (typeof rows)[number]) =>
      kind === 'quali' ? (r.qualiTimes.filter(Boolean).at(-1) ?? r.bestLap.value) : r.bestLap.value;
    const best = parseLapTime(placed[0] ? time(placed[0]) : undefined);
    result = placed.map((r, i) => {
      const t = time(r);
      const ms = parseLapTime(t);
      const pos = r.position ?? i + 1;
      const knockedOutIn: 1 | 2 | undefined =
        hasQualiParts && q2Cut > 0 && pos > q2Cut
          ? 1
          : hasQualiParts && q3Cut > 0 && pos > q3Cut
            ? 2
            : undefined;
      let gap: string | undefined;
      if (kind === 'practice' && i > 0 && ms !== undefined && best !== undefined) {
        gap = `+${formatLapTime(ms - best)}`;
      } else if (hasQualiParts && ms !== undefined) {
        if (knockedOutIn === 1 && q1CutMs !== undefined && ms >= q1CutMs) {
          gap = `+${formatLapTime(ms - q1CutMs)}`;
        } else if (knockedOutIn === 2 && q2CutMs !== undefined && ms >= q2CutMs) {
          gap = `+${formatLapTime(ms - q2CutMs)}`;
        } else if (!knockedOutIn && i > 0 && best !== undefined && ms >= best) {
          gap = `+${formatLapTime(ms - best)}`;
        }
      }
      return {
        ...car(r.num),
        position: r.position,
        result: t ?? '',
        gap,
        ...(hasQualiParts
          ? { quali: [r.qualiTimes[0], r.qualiTimes[1], r.qualiTimes[2]], knockedOutIn }
          : {}),
        retired: r.retired,
        penaltyMs: 0,
      };
    });
  }

  // The fastest lap: the session's best, with the lap it came on.
  let fastest: SessionSummary['fastest'];
  for (const r of rows) {
    const ms = parseLapTime(r.bestLap.value);
    if (ms === undefined || (fastest && ms >= parseLapTime(fastest.time)!)) continue;
    const lap = state.derived.laps[r.num]?.find((l) => l.time === ms)?.lap;
    fastest = { ...car(r.num), time: r.bestLap.value!, lap };
  }

  const stints = selectStints(state);
  const strategies =
    kind === 'race'
      ? result.map((r) => ({
          ...car(r.num),
          stints: (stints[r.num] ?? []).map((s) => ({
            compound: s.compound,
            laps: Math.max(0, s.endLap - s.startLap + 1),
          })),
        }))
      : [];

  // Every penalty given, and whether it was served.
  const penalties: SessionSummary['penalties'] = [];
  for (const msg of [...selectRaceControl(state)].reverse()) {
    const p = parsePenalty(msg.Message);
    if (!p || p.served) continue;
    const open = (penaltiesOpen[p.num] ?? []).some((q) => q.t === msg.t && q.kind === p.kind);
    penalties.push({
      ...car(p.num),
      penalty:
        p.kind === 'time'
          ? `${p.seconds} s`
          : p.kind === 'driveThrough'
            ? 'drive-through'
            : `${p.seconds} s stop-and-go`,
      reason: p.reason,
      served: !open,
    });
  }

  const moved = kind === 'race' ? rows.filter((r) => !r.retired && r.positionsGained !== undefined) : [];
  const mover = (r: (typeof rows)[number]) => ({ ...car(r.num), from: r.gridPos!, to: r.position! });
  const movers = {
    up: moved
      .filter((r) => r.positionsGained! > 0)
      .sort((a, b) => b.positionsGained! - a.positionsGained!)
      .slice(0, 3)
      .map(mover),
    down: moved
      .filter((r) => r.positionsGained! < 0)
      .sort((a, b) => a.positionsGained! - b.positionsGained!)
      .slice(0, 3)
      .map(mover),
  };

  const sessionPath = info?.Path ?? '';
  const radio = sessionPath
    ? selectTeamRadio(state)
        .slice(0, RADIO)
        .reverse()
        .map((c) => ({ ...car(c.num), path: sessionPath + c.path }))
    : [];

  return {
    kind,
    penaltiesApplied,
    result,
    fastest,
    ...(qualiParts ? { qualiParts } : {}),
    strategies,
    penalties,
    movers,
    radio,
  };
}
