// The replay's guide under the player: its chapters to jump to, the driver followed, and the pace
// (everything, only the highlights, or the quiet stretches faster).

import { isRaceLike, kindOfInfo, selectDriverRows, visibleChapters, type Chapter } from '@gapline/core';
import {
  Crosshair,
  Flag,
  FlagTriangleRight,
  Gauge,
  Play,
  Siren,
  Sparkles,
  Timer,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { connection } from '../../lib/session/connection';
import { usePlaybackNow } from '../../lib/session/hooks';
import {
  followed,
  highlightJump,
  PACES,
  smartSpeed,
  useReplayGuide,
  watchWindows,
  type Pace,
} from '../../lib/session/replay-guide';
import { playbackNow, useSession } from '../../lib/session/store';
import { useSettings } from '../../lib/ui/settings';
import { useUi } from '../../lib/ui/ui';
import { PillSelect } from '../ui/PillSelect';
import { filterMoments } from './KeyMoments';

const CHAPTER_ICON: Record<Chapter['kind'], typeof Flag> = {
  start: Play,
  part: Timer,
  pits: Wrench,
  sc: Siren,
  vsc: Siren,
  red: Flag,
  finale: FlagTriangleRight,
  end: Flag,
};

const CHAPTER_COLOR: Partial<Record<Chapter['kind'], string>> = {
  pits: 'var(--t-pit)',
  sc: 'var(--s-serious)',
  vsc: 'var(--s-serious)',
  red: 'var(--s-critical)',
  finale: 'var(--accent)',
};

type T = ReturnType<typeof useTranslation>['t'];

export function chapterName(t: T, c: Chapter): string {
  return c.kind === 'part' ? t('guide.chapter.part', { part: c.part }) : t(`guide.chapter.${c.kind}`);
}

/** The chapters the viewer may see now (in spoiler-free mode, none still to come that tell). */
export function useChapters(now: number): Chapter[] {
  const chapters = useSession((s) => s.markers?.chapters);
  const spoilerFree = useSettings((s) => s.spoilerFree);
  return useMemo(
    () => (spoilerFree ? visibleChapters(chapters ?? [], now) : (chapters ?? [])),
    [chapters, spoilerFree, now],
  );
}

/** The stretches the highlights and the smart pace keep, from the moments the filters let through. */
export function useWatchWindows() {
  const moments = useSession((s) => s.markers?.moments);
  const filter = useSettings((s) => s.momentFilter);
  const follow = useReplayGuide((s) => s.follow);
  return useMemo(
    () => watchWindows(followed(filterMoments(moments, filter), follow)),
    [moments, filter, follow],
  );
}

export function ReplayGuide() {
  const { t } = useTranslation();
  const now = usePlaybackNow(500);
  const range = useSession((s) => s.range);
  const chapters = useChapters(now);
  const race = useSession((s) => isRaceLike(kindOfInfo(s.state.topics.SessionInfo)));
  const hasMoments = useSession((s) => (s.markers?.moments?.length ?? 0) > 0);
  usePace();
  if (!range) return null;
  const current = chapters.findLastIndex((c) => c.t <= now + 500);
  return (
    <div
      data-testid="replay-guide"
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-2 pl-1"
    >
      {chapters.length ? (
        <div
          role="list"
          aria-label={t('guide.chapters')}
          className="moments-strip flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5 max-lg:basis-full"
          data-testid="chapters"
        >
          {chapters.map((c, i) => {
            const Icon = CHAPTER_ICON[c.kind];
            return (
              <button
                key={`${c.kind}-${c.t}`}
                type="button"
                role="listitem"
                data-testid="chapter"
                data-kind={c.kind}
                aria-current={i === current ? 'true' : undefined}
                onClick={() => connection.send({ type: 'seek', t: c.t })}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  i === current
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface-2 text-ink-1 hover:border-ink-3'
                }`}
              >
                <Icon
                  size={12}
                  aria-hidden
                  style={i === current ? undefined : { color: CHAPTER_COLOR[c.kind] ?? 'var(--ink-3)' }}
                />
                {chapterName(t, c)}
                {race && c.lap !== undefined && c.kind !== 'start' ? (
                  <span className={`tabular ${i === current ? 'text-white/80' : 'text-ink-3'}`}>
                    {t('moments.lap', { lap: c.lap })}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <span className="flex-1" />
      )}
      <FollowSelect />
      {hasMoments ? <PaceSelect /> : null}
    </div>
  );
}

function FollowSelect() {
  const { t } = useTranslation();
  const follow = useReplayGuide((s) => s.follow);
  const drivers = useSession((s) => s.state.topics.DriverList);
  const state = useSession((s) => s.state);
  // The field in its order now, as the tower has it; refreshed when the field changes, not each lap.
  const rows = useMemo(
    () =>
      selectDriverRows(state)
        .slice()
        .sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || a.line - b.line),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drivers],
  );
  if (!rows.length) return null;
  return (
    <PillSelect
      icon={<Crosshair size={13} />}
      value={follow ?? ''}
      aria-label={t('guide.follow')}
      title={t('guide.followTitle')}
      data-testid="follow-select"
      className={follow ? '[&_select]:border-accent' : ''}
      onChange={(e) => {
        const tla = e.target.value || undefined;
        useReplayGuide.getState().set({ follow: tla });
        const num = rows.find((r) => r.tla === tla)?.num;
        if (num) useUi.getState().select(num);
      }}
    >
      <option value="">{t('guide.followNone')}</option>
      {rows.map((r) => (
        <option key={r.num} value={r.tla}>
          {r.tla} · {r.name}
        </option>
      ))}
    </PillSelect>
  );
}

const PACE_ICON: Record<Pace, ReactNode> = {
  normal: <Play size={12} />,
  highlights: <Sparkles size={12} />,
  smart: <Gauge size={12} />,
};

function PaceSelect() {
  const { t } = useTranslation();
  const pace = useReplayGuide((s) => s.pace);
  return (
    <div
      className="seg flex items-center rounded-full bg-surface-2 p-1"
      role="radiogroup"
      aria-label={t('guide.pace')}
      data-testid="pace"
    >
      {PACES.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={pace === p}
          title={t(`guide.paceTitle.${p}`)}
          data-testid={`pace-${p}`}
          onClick={() => useReplayGuide.getState().set({ pace: p })}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
            pace === p ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'
          }`}
        >
          {PACE_ICON[p]}
          {t(`guide.paceName.${p}`)}
        </button>
      ))}
    </div>
  );
}

/** A jump just sent lands a moment later: not another one before then (ms, wall clock). */
const SEEK_SETTLE_MS = 1_500;
const TICK_MS = 250;

/** Plays the highlights only, or the quiet stretches faster, while the pace says so. */
function usePace() {
  const pace = useReplayGuide((s) => s.pace);
  const windows = useWatchWindows();
  const base = useRef<number>(undefined);
  const sent = useRef<number>(undefined);

  // Back to the chosen speed when leaving the smart pace.
  useEffect(() => {
    if (pace !== 'smart') return;
    base.current = useSession.getState().clock.speed;
    sent.current = undefined;
    return () => {
      const b = base.current;
      if (b !== undefined && useSession.getState().clock.speed !== b)
        connection.send({ type: 'speed', speed: b });
      base.current = undefined;
    };
  }, [pace]);

  useEffect(() => {
    if (pace === 'normal' || !windows.length) return;
    let lastSeek = 0;
    const id = setInterval(() => {
      const { clock, range } = useSession.getState();
      if (!clock.playing || !range) return;
      const now = playbackNow();
      if (pace === 'highlights') {
        if (Date.now() - lastSeek < SEEK_SETTLE_MS) return;
        const to = highlightJump(windows, now);
        if (to !== undefined && to < range.end) {
          lastSeek = Date.now();
          connection.send({ type: 'seek', t: to });
        }
        return;
      }
      // Smart: a speed the viewer picks becomes the speed for the stretches worth watching.
      if (clock.speed !== sent.current && clock.speed !== base.current) base.current = clock.speed;
      const want = smartSpeed(windows, now, base.current ?? clock.speed);
      if (want !== clock.speed) {
        sent.current = want;
        connection.send({ type: 'speed', speed: want });
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [pace, windows]);
}
