// The replay's key moments in a strip under the player: passes, pit stops, fastest laps and what
// race control did, in the order they happened. One click jumps there; the one last passed is
// marked and kept in view.

import {
  formatClock,
  keyMoments,
  visibleMoments,
  isRaceLike,
  kindOfInfo,
  type Moment,
  type MomentKind,
} from '@gapline/core';
import {
  ChevronsUp,
  Flag,
  OctagonX,
  Siren,
  SkipBack,
  SkipForward,
  Timer,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { connection } from '../../lib/session/connection';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings, type MomentFilter } from '../../lib/ui/settings';
import { followed, useReplayGuide } from '../../lib/session/replay-guide';
import { playbackNow, useSession } from '../../lib/session/store';
import { PillSelect } from '../ui/PillSelect';

export const MOMENT_FILTERS: readonly MomentFilter[] = ['all', 'passes', 'pits', 'fastest', 'control'];

const GROUP: Record<MomentKind, Exclude<MomentFilter, 'all'>> = {
  overtake: 'passes',
  pit: 'pits',
  fastest: 'fastest',
  retired: 'control',
  sc: 'control',
  vsc: 'control',
  red: 'control',
  penalty: 'control',
  chequered: 'control',
};

export const ICON: Record<MomentKind, LucideIcon> = {
  overtake: ChevronsUp,
  pit: Wrench,
  fastest: Timer,
  retired: OctagonX,
  sc: Siren,
  vsc: Siren,
  red: Flag,
  penalty: TriangleAlert,
  chequered: Flag,
};

export const COLOR: Record<MomentKind, string> = {
  overtake: 'var(--t-green)',
  pit: 'var(--t-pit)',
  fastest: 'var(--t-purple)',
  retired: 'var(--ink-3)',
  sc: 'var(--s-serious)',
  vsc: 'var(--s-serious)',
  red: 'var(--s-critical)',
  penalty: 'var(--s-warning)',
  chequered: 'var(--ink-1)',
};

/** The moments the filter lets through. */
export function filterMoments(moments: readonly Moment[] | undefined, filter: MomentFilter): Moment[] {
  return (moments ?? []).filter((m) => filter === 'all' || GROUP[m.kind] === filter);
}

/** The last moment at or before `now` (a jump lands on it, so a little slack). */
export function currentMoment(moments: readonly Moment[], now: number): number {
  let i = -1;
  while (i + 1 < moments.length && moments[i + 1]!.t <= now + 500) i++;
  return i;
}

/** Back within this long after a moment: to the one before it. */
const RESTART_MS = 3_000;

/** Jump to the next (1) or previous (−1) moment the filter lets through. */
export function seekMoment(delta: 1 | -1) {
  const session = useSession.getState();
  const settings = useSettings.getState();
  const moments = settings.spoilerFree
    ? visibleMoments(keyMoments(session.state), Math.min(playbackNow(), session.state.t))
    : session.markers?.moments;
  const list = followed(filterMoments(moments, settings.momentFilter), useReplayGuide.getState().follow);
  const now = playbackNow();
  const i = currentMoment(list, now);
  // Back: to the one passed last, or, just after it, to the one before (as a player's back button).
  const target = delta > 0 ? list[i + 1] : list[i >= 0 && now - list[i]!.t < RESTART_MS ? i - 1 : i];
  if (target) connection.send({ type: 'seek', t: target.t });
}

export function KeyMoments() {
  const { t } = useTranslation();
  const markers = useSession((s) => s.markers);
  const range = useSession((s) => s.range);
  const race = useSession((s) => isRaceLike(kindOfInfo(s.state.topics.SessionInfo)));
  const shown = useSettings((s) => s.replayMoments);
  const filter = useSettings((s) => s.momentFilter);
  const set = useSettings((s) => s.set);
  const now = usePlaybackNow(500);
  const strip = useRef<HTMLDivElement>(null);

  const spoilerFree = useSettings((s) => s.spoilerFree);
  const state = useSession((s) => s.state);
  const known = useMemo(() => (spoilerFree ? keyMoments(state) : []), [state, spoilerFree]);
  const all = useMemo(
    () => (spoilerFree ? visibleMoments(known, Math.min(now, state.t)) : markers?.moments),
    [spoilerFree, known, now, state.t, markers],
  );
  const follow = useReplayGuide((s) => s.follow);
  const list = useMemo(() => followed(filterMoments(all, filter), follow), [all, filter, follow]);
  const groups = useMemo(() => new Set((all ?? []).map((m) => GROUP[m.kind])), [all]);
  const current = currentMoment(list, now);

  // A mouse's wheel scrolls the strip along.
  useEffect(() => {
    const box = strip.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || box.scrollWidth <= box.clientWidth) return;
      box.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [shown, all]);

  // Keep the one last passed in view, in the middle where it can be.
  useEffect(() => {
    const box = strip.current;
    const el = box?.children[current] as HTMLElement | undefined;
    if (!box || !el) return;
    const left = el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  }, [current, list]);

  if (!shown || !all?.length || !range) return null;
  // Times from the session's start, as the player's clock.
  const start = markers?.sessionStatus.find((x) => x.status === 'Started')?.t ?? range.start;

  return (
    <div data-testid="key-moments" className="mt-2 flex items-center gap-2 border-t border-line pt-2 pl-1">
      <PillSelect
        value={filter}
        onChange={(e) => set({ momentFilter: e.target.value as MomentFilter })}
        aria-label={t('moments.filter')}
        data-testid="moments-filter"
        className="shrink-0"
      >
        {MOMENT_FILTERS.filter((f) => f === 'all' || groups.has(f)).map((f) => (
          <option key={f} value={f}>
            {t(`moments.show.${f}`)}
          </option>
        ))}
      </PillSelect>
      <button
        type="button"
        title={t('moments.prev')}
        aria-label={t('moments.prev')}
        onClick={() => seekMoment(-1)}
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink-1 max-sm:hidden"
      >
        <SkipBack size={14} />
      </button>
      <div
        ref={strip}
        role="list"
        aria-label={t('moments.title')}
        className="moments-strip flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5"
      >
        {list.map((m, i) => {
          const Icon = ICON[m.kind];
          const when =
            race && m.lap !== undefined
              ? t('moments.lap', { lap: m.lap })
              : formatClock(Math.max(0, m.t - start));
          return (
            <button
              key={`${m.kind}-${m.t}-${m.cars[0] ?? ''}`}
              type="button"
              role="listitem"
              data-testid="moment"
              data-kind={m.kind}
              aria-current={i === current ? 'true' : undefined}
              onClick={() => connection.send({ type: 'seek', t: m.t })}
              className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs whitespace-nowrap ${
                i === current
                  ? 'border-ink-2 bg-surface-3 text-ink-1'
                  : i < current
                    ? 'border-line bg-surface-2 text-ink-2 hover:text-ink-1'
                    : 'border-line bg-surface-2 text-ink-1 hover:border-ink-3'
              }`}
            >
              <span className="text-ink-3 tabular">{when}</span>
              <Icon size={12} style={{ color: COLOR[m.kind] }} aria-hidden />
              <span>{momentText(t, m)}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        title={t('moments.next')}
        aria-label={t('moments.next')}
        onClick={() => seekMoment(1)}
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink-1 max-sm:hidden"
      >
        <SkipForward size={14} />
      </button>
    </div>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

/** A moment in words: "VER passes RUS for P3". */
export function momentText(t: T, m: Moment): string {
  const [a = '', b = ''] = m.cars;
  const d = m.data ?? {};
  switch (m.kind) {
    case 'overtake':
      return t('moments.overtake', { a, b, place: d.place });
    case 'pit': {
      const parts = [t('moments.pit', { a })];
      if (d.stop !== undefined) parts.push(t('moments.stop', { stop: d.stop }));
      if (d.from !== undefined && d.to !== undefined) parts.push(`P${d.from} → P${d.to}`);
      return parts.join(' · ');
    }
    case 'fastest':
      return t('moments.fastest', { a, time: d.time });
    case 'retired':
      return t('moments.retired', { a });
    case 'penalty':
      return `${a} ${t(`moments.penalty.${d.penalty ?? 'time'}`, { seconds: d.seconds })}`;
    default:
      return t(`moments.${m.kind}`);
  }
}
