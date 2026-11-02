import { formatClock, type Markers } from '@gapline/core';
import {
  ChevronsLeft,
  ChevronsRight,
  Link2,
  ListVideo,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { connection } from '../lib/connection';
import { usePlaybackNow } from '../lib/hooks';
import { useSettings } from '../lib/settings';
import { copyShareLink } from '../lib/share';
import { playbackNow, useSession } from '../lib/store';
import { seekMoment } from './KeyMoments';
import { PillSelect } from './PillSelect';

export const SPEEDS = [0.5, 1, 2, 4, 8, 16] as const;

/** Lap being driven at time t, from lap start markers. */
export function lapAt(markers: Markers | undefined, t: number): number | undefined {
  let lap: number | undefined;
  for (const l of markers?.laps ?? []) {
    if (l.t <= t) lap = l.lap;
    else break;
  }
  return lap;
}

export function sessionStartOf(markers: Markers | undefined, fallback: number): number {
  return markers?.sessionStatus.find((s) => s.status === 'Started')?.t ?? fallback;
}

export const replayActions = {
  toggle() {
    const { clock } = useSession.getState();
    connection.send({ type: clock.playing ? 'pause' : 'play' });
  },
  seekBy(ms: number) {
    connection.send({ type: 'seek', t: playbackNow() + ms });
  },
  seekLap(delta: number) {
    const { markers } = useSession.getState();
    const now = playbackNow();
    const laps = markers?.laps ?? [];
    const current = lapAt(markers, now);
    if (current === undefined) {
      if (delta > 0 && laps[0]) connection.send({ type: 'seek', t: laps[0].t });
      return;
    }
    const target = laps.find((l) => l.lap === current + delta);
    if (target) connection.send({ type: 'seek', t: target.t });
    else if (delta < 0) connection.send({ type: 'seek', t: laps.find((l) => l.lap === current)?.t ?? now });
  },
  seekToLap(lap: number) {
    const target = useSession.getState().markers?.laps.find((l) => l.lap === lap);
    if (target) connection.send({ type: 'seek', t: target.t });
  },
  speed(delta: number) {
    const { clock } = useSession.getState();
    const i = SPEEDS.indexOf(clock.speed as (typeof SPEEDS)[number]);
    const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 1 : i) + delta))]!;
    connection.send({ type: 'speed', speed: next });
  },
};

export function ReplayControls() {
  const { t } = useTranslation();
  const clock = useSession((s) => s.clock);
  const range = useSession((s) => s.range);
  const markers = useSession((s) => s.markers);
  const totalLaps = useSession((s) => s.state.topics.LapCount?.TotalLaps);
  const moments = useSession((s) => s.markers?.moments?.length ?? 0);
  const momentsShown = useSettings((s) => s.replayMoments);
  const now = usePlaybackNow(250);
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const safeMarkers =
    spoilerFree && markers
      ? {
          ...markers,
          laps: markers.laps.filter((m) => m.t <= now),
          notes: markers.notes.filter((m) => m.t <= now),
          trackStatus: markers.trackStatus.filter((m) => m.t <= now),
        }
      : markers;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable))
        return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const handled = (() => {
        switch (e.key) {
          case ' ':
            replayActions.toggle();
            return true;
          case 'ArrowLeft':
            replayActions.seekBy(e.shiftKey ? -60_000 : -10_000);
            return true;
          case 'ArrowRight':
            replayActions.seekBy(e.shiftKey ? 60_000 : 10_000);
            return true;
          case ',':
            replayActions.seekLap(-1);
            return true;
          case '.':
            replayActions.seekLap(1);
            return true;
          case '[':
            replayActions.speed(-1);
            return true;
          case ']':
            replayActions.speed(1);
            return true;
          case '<':
            seekMoment(-1);
            return true;
          case '>':
            seekMoment(1);
            return true;
        }
        return false;
      })();
      if (handled) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!range) return null;
  const start = sessionStartOf(markers, range.start);
  const lap = lapAt(markers, now);
  const elapsed = now - start;

  return (
    // The second line of the session's bar: buttons and time above the timeline, or, where the screen
    // is wide enough, all on one row with the timeline in the middle.
    <div
      data-testid="replay-controls"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-line pt-3 pl-1 xl:flex xl:gap-x-5"
    >
      <div className="flex flex-wrap items-center gap-1 max-sm:col-span-2 xl:shrink-0 xl:flex-nowrap">
        <IconButton label={t('replay.prevLap')} onClick={() => replayActions.seekLap(-1)}>
          <ChevronsLeft size={16} />
        </IconButton>
        <IconButton label={t('replay.back10')} onClick={() => replayActions.seekBy(-10_000)}>
          <RotateCcw size={15} />
        </IconButton>
        <button
          type="button"
          data-testid="play-toggle"
          onClick={replayActions.toggle}
          aria-label={clock.playing ? t('replay.pause') : t('replay.play')}
          className="flex size-9 items-center justify-center rounded-full bg-ink-1 text-page hover:opacity-90"
        >
          {clock.playing ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
        </button>
        <IconButton label={t('replay.forward10')} onClick={() => replayActions.seekBy(10_000)}>
          <RotateCw size={15} />
        </IconButton>
        <IconButton label={t('replay.nextLap')} onClick={() => replayActions.seekLap(1)}>
          <ChevronsRight size={16} />
        </IconButton>
        {/* A menu where the buttons would push the time onto a line of its own. */}
        <PillSelect
          className="ml-1 lg:hidden"
          value={clock.speed}
          onChange={(e) => connection.send({ type: 'speed', speed: Number(e.target.value) })}
          aria-label={t('replay.speed')}
          data-testid="speed-select"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </PillSelect>
        <div
          className="seg ml-2 hidden items-center rounded-md bg-surface-2 p-1 lg:flex"
          role="group"
          aria-label={t('replay.speed')}
        >
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={clock.speed === s}
              onClick={() => connection.send({ type: 'speed', speed: s })}
              className={`rounded px-2.5 py-1 text-xs tabular ${clock.speed === s ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
            >
              {s}×
            </button>
          ))}
        </div>
        <IconButton label={t('share.copyMoment')} onClick={() => void copyShareLink()}>
          <Link2 size={15} />
        </IconButton>
        {moments ? (
          <IconButton
            label={t(momentsShown ? 'moments.hide' : 'moments.showStrip')}
            pressed={momentsShown}
            testId="moments-toggle"
            onClick={() => useSettings.getState().set({ replayMoments: !momentsShown })}
          >
            <ListVideo size={15} />
          </IconButton>
        ) : null}
      </div>
      <div className="flex items-baseline justify-between gap-3 text-sm whitespace-nowrap tabular max-sm:col-span-2 xl:order-3">
        {lap !== undefined ? (
          <span data-testid="replay-lap">
            {t('replay.lap', { lap })}
            {totalLaps ? <span className="text-ink-3"> / {totalLaps}</span> : null}
          </span>
        ) : null}
        <span className="ml-auto flex items-baseline gap-3">
          <span className="font-semibold" data-testid="replay-time">
            {elapsed < 0 ? `−${formatClock(-elapsed)}` : formatClock(elapsed)}
          </span>
          <span className="text-ink-3">/ {formatClock(range.end - start)}</span>
        </span>
      </div>
      <div className="col-span-2 xl:order-2 xl:min-w-0 xl:flex-1">
        <Scrubber start={range.start} end={range.end} sessionStart={start} now={now} markers={safeMarkers} />
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  pressed,
  testId,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      data-testid={testId}
      onClick={onClick}
      className={`flex size-8 items-center justify-center rounded-md hover:bg-surface-2 hover:text-ink-1 ${pressed ? 'text-ink-1' : 'text-ink-2'}`}
    >
      {children}
    </button>
  );
}

const BAND_COLOR: Record<string, string> = {
  '2': 'var(--s-warning)',
  '4': 'var(--s-serious)',
  '5': 'var(--s-critical)',
  '6': 'var(--s-serious)',
  '7': 'var(--s-serious)',
};

const NOTE_COLOR: Record<string, string> = {
  red: 'var(--s-critical)',
  sc: 'var(--s-serious)',
  vsc: 'var(--s-serious)',
  penalty: 'var(--s-warning)',
  chequered: 'var(--ink-1)',
};

function Scrubber({
  start,
  end,
  sessionStart,
  now,
  markers,
}: {
  start: number;
  end: number;
  sessionStart: number;
  now: number;
  markers?: Markers;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number>();
  const [drag, setDrag] = useState<number>();
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const bandEnd = spoilerFree ? now : end;
  const span = Math.max(1, end - start);
  const pct = (time: number) => `${((Math.min(Math.max(time, start), end) - start) / span) * 100}%`;

  const bands = useMemo(() => {
    const out: { from: number; to: number; status: string }[] = [];
    const list = markers?.trackStatus ?? [];
    list.forEach((s, i) => {
      if (!BAND_COLOR[s.status]) return;
      out.push({ from: s.t, to: list[i + 1]?.t ?? bandEnd, status: s.status });
    });
    return out;
  }, [markers, bandEnd]);

  const laps = markers?.laps ?? [];
  const labelEvery = laps.length > 40 ? 10 : 5;

  const timeAt = (e: ReactPointerEvent) => {
    const rect = ref.current!.getBoundingClientRect();
    return start + Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * span;
  };

  const shown = drag ?? now;
  const tip = drag ?? hover;
  // Centred over the pointer, but slid inwards at the ends so it stays within the bar.
  const tipShift = tip === undefined ? 0 : ((Math.min(Math.max(tip, start), end) - start) / span) * 100;

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={t('replay.timeline')}
      aria-valuemin={0}
      aria-valuemax={Math.round(span / 1000)}
      aria-valuenow={Math.round((now - start) / 1000)}
      aria-valuetext={formatClock(now - sessionStart)}
      data-testid="scrubber"
      className="relative h-9 cursor-pointer touch-none select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(timeAt(e));
      }}
      onPointerMove={(e) => {
        const time = timeAt(e);
        setHover(time);
        if (drag !== undefined) setDrag(time);
      }}
      onPointerUp={(e) => {
        if (drag === undefined) return;
        connection.send({ type: 'seek', t: timeAt(e) });
        setDrag(undefined);
      }}
      onPointerLeave={() => setHover(undefined)}
    >
      {/* note markers */}
      {markers?.notes.map((n, i) => (
        <span
          key={i}
          title={n.text}
          className="absolute top-0 size-0 -translate-x-1/2 border-x-4 border-t-[6px] border-x-transparent"
          style={{ left: pct(n.t), borderTopColor: NOTE_COLOR[n.kind] }}
        />
      ))}
      {/* track */}
      <div className="absolute inset-x-0 top-3 h-2 overflow-hidden rounded-full bg-surface-3">
        <div className="absolute inset-y-0 left-0 bg-ink-3" style={{ width: pct(shown) }} />
        {bands.map((b, i) => (
          <div
            key={i}
            className="absolute inset-y-0"
            style={{
              left: pct(b.from),
              width: `calc(${pct(b.to)} - ${pct(b.from)})`,
              background: BAND_COLOR[b.status],
              opacity: b.status === '2' ? 0.55 : 0.9,
            }}
          />
        ))}
      </div>
      {/* lap ticks */}
      {laps.map((l) => (
        <span
          key={l.lap}
          className="absolute top-[22px] h-1.5 w-px"
          style={{ left: pct(l.t), background: 'var(--axis)' }}
        >
          {l.lap % labelEvery === 0 ? (
            <span className="absolute top-1.5 -translate-x-1/2 text-[0.5625rem] text-ink-3 tabular">
              {l.lap}
            </span>
          ) : null}
        </span>
      ))}
      {/* playhead */}
      <span
        className="absolute top-2 size-4 -translate-x-1/2 rounded-full border-2 border-page bg-ink-1 shadow"
        style={{ left: pct(shown) }}
      />
      {tip !== undefined ? (
        <span
          className="pointer-events-none absolute -top-7 rounded bg-surface-3 px-1.5 py-0.5 text-[0.6875rem] whitespace-nowrap tabular"
          style={{ left: pct(tip), transform: `translateX(-${tipShift}%)` }}
        >
          {formatClock(Math.abs(tip - sessionStart))}
          {lapAt(markers, tip) !== undefined ? ` · ${t('replay.lap', { lap: lapAt(markers, tip) })}` : ''}
        </span>
      ) : null}
    </div>
  );
}
