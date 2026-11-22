import {
  formatClock,
  keyMoments,
  visibleMoments,
  type Chapter,
  type ExcitementBin,
  type Markers,
  type Moment,
} from '@gapline/core';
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
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { connection } from '../../lib/session/connection';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { copyShareLink } from '../../lib/ui/share';
import { useSession } from '../../lib/session/store';
import { lapAt, replayActions, sessionStartOf, SPEEDS } from '../../lib/session/replay-actions';
import { followed, useReplayGuide } from '../../lib/session/replay-guide';
import { COLOR, filterMoments, ICON, momentText, seekMoment } from './KeyMoments';
import { chapterName, useChapters } from './ReplayGuide';
import { PillSelect } from '../ui/PillSelect';

// The player's actions live apart from it, so the command palette can use them without loading
// the player (and the dashboard around it) with the app.
export { lapAt, replayActions, sessionStartOf, SPEEDS } from '../../lib/session/replay-actions';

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

  // What the timeline marks: the moments the filters let through, the chapters, and how much
  // happened when; in spoiler-free mode only what is known at the cursor.
  const filter = useSettings((s) => s.momentFilter);
  const follow = useReplayGuide((s) => s.follow);
  const state = useSession((s) => s.state);
  const known = useMemo(() => (spoilerFree ? keyMoments(state) : []), [state, spoilerFree]);
  const ticks = useMemo(
    () =>
      followed(
        filterMoments(spoilerFree ? visibleMoments(known, Math.min(now, state.t)) : markers?.moments, filter),
        follow,
      ),
    [spoilerFree, known, now, state.t, markers, filter, follow],
  );
  const chapters = useChapters(now);
  const heat = useMemo(
    () => (spoilerFree ? markers?.excitement?.filter((b) => b.knownAt <= now) : markers?.excitement),
    [spoilerFree, markers, now],
  );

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
        <Scrubber
          start={range.start}
          end={range.end}
          sessionStart={start}
          now={now}
          markers={safeMarkers}
          moments={ticks}
          chapters={chapters}
          heat={heat}
        />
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

/** Within this many pixels the pointer snaps to a moment or chapter (hold Alt not to). */
const SNAP_PX = 8;
/** Dragging this far above or below the bar scrubs finer: a quarter, then a tenth as fast. */
const FINE_PX = [40, 100] as const;
/** A drag seeks as it goes, at most this often (ms), so the dashboard follows the finger. */
const LIVE_SEEK_MS = 120;
/** A drag let go this close to the end (ms) does not play on. */
const END_MS = 1000;

interface Snap {
  t: number;
  moment?: Moment;
  chapter?: Chapter;
}

function Scrubber({
  start,
  end,
  sessionStart,
  now,
  markers,
  moments,
  chapters,
  heat,
}: {
  start: number;
  end: number;
  sessionStart: number;
  now: number;
  markers?: Markers;
  moments: Moment[];
  chapters: Chapter[];
  heat?: ExcitementBin[];
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Snap>();
  const [drag, setDrag] = useState<Snap & { fine: number }>();
  const dragRef = useRef<{ x: number; t: number; resume: boolean; lastSent: number; timer?: number }>(
    undefined,
  );
  const spoilerFree = useSettings((s) => s.spoilerFree);
  const bandEnd = spoilerFree ? now : end;
  const span = Math.max(1, end - start);
  const frac = (time: number) => (Math.min(Math.max(time, start), end) - start) / span;
  const pct = (time: number) => `${frac(time) * 100}%`;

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

  const width = () => ref.current?.getBoundingClientRect().width ?? 1;
  const rawAt = (clientX: number) => {
    const rect = ref.current!.getBoundingClientRect();
    return start + Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * span;
  };

  /** The moment or chapter near a time, within a few pixels. */
  const snapAt = (time: number): Snap => {
    const reach = (SNAP_PX / width()) * span;
    let best: Snap | undefined;
    let dist = reach;
    for (const c of chapters)
      if (Math.abs(c.t - time) <= dist) {
        dist = Math.abs(c.t - time);
        best = { t: c.t, chapter: c };
      }
    for (const m of moments)
      if (Math.abs(m.t - time) <= dist) {
        dist = Math.abs(m.t - time);
        best = { t: m.t, moment: m };
      }
    return best ?? { t: time };
  };

  const send = (time: number) => connection.send({ type: 'seek', t: time });
  /** Seek while dragging: now, or as soon as the last one has had its time. */
  const liveSeek = (time: number) => {
    const d = dragRef.current;
    if (!d) return;
    window.clearTimeout(d.timer);
    const wait = LIVE_SEEK_MS - (Date.now() - d.lastSent);
    if (wait <= 0) {
      d.lastSent = Date.now();
      send(time);
    } else
      d.timer = window.setTimeout(() => {
        d.lastSent = Date.now();
        send(time);
      }, wait);
  };

  const fineOf = (clientY: number) => {
    const rect = ref.current!.getBoundingClientRect();
    const dy = Math.max(rect.top - clientY, clientY - rect.bottom, 0);
    return dy >= FINE_PX[1] ? 0.1 : dy >= FINE_PX[0] ? 0.25 : 1;
  };

  const shown = drag?.t ?? now;
  const tip = drag ?? hover;
  // Centred over the pointer, but slid inwards at the ends so it stays within the bar.
  const tipShift = tip === undefined ? 0 : frac(tip.t) * 100;
  const tipChapter = tip?.chapter;
  const tipLap = tip ? lapAt(markers, tip.t) : undefined;
  const TipIcon = tip?.moment ? ICON[tip.moment.kind] : undefined;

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
      data-dragging={drag ? 'true' : undefined}
      className="group relative h-12 cursor-pointer touch-none select-none"
      onKeyDown={(e) => {
        const handled = (() => {
          switch (e.key) {
            case 'Home':
              send(start);
              return true;
            case 'End':
              send(end);
              return true;
            case 'PageUp':
              replayActions.seekLap(-1);
              return true;
            case 'PageDown':
              replayActions.seekLap(1);
              return true;
          }
          return false;
        })();
        if (handled) e.preventDefault();
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const playing = useSession.getState().clock.playing;
        // Paused while scrubbing, as a video player does; playing again on release.
        if (playing) connection.send({ type: 'pause' });
        const snap = e.altKey ? { t: rawAt(e.clientX) } : snapAt(rawAt(e.clientX));
        dragRef.current = { x: e.clientX, t: snap.t, resume: playing, lastSent: 0 };
        setDrag({ ...snap, fine: 1 });
        liveSeek(snap.t);
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d) {
          setHover(e.altKey ? { t: rawAt(e.clientX) } : snapAt(rawAt(e.clientX)));
          return;
        }
        const fine = fineOf(e.clientY);
        let snap: Snap;
        if (fine < 1) {
          // Finer: the pointer's movement counts for less, from where the drag is now.
          const time = Math.min(end, Math.max(start, d.t + ((e.clientX - d.x) / width()) * span * fine));
          snap = { t: time };
        } else {
          snap = e.altKey ? { t: rawAt(e.clientX) } : snapAt(rawAt(e.clientX));
        }
        d.x = e.clientX;
        d.t = snap.t;
        setDrag({ ...snap, fine });
        liveSeek(snap.t);
      }}
      onPointerUp={() => {
        const d = dragRef.current;
        if (!d) return;
        window.clearTimeout(d.timer);
        send(d.t);
        // Let go at the end, it stays there: playing on from the end would start the replay over.
        if (d.resume && d.t < end - END_MS) connection.send({ type: 'play' });
        dragRef.current = undefined;
        setDrag(undefined);
      }}
      onPointerCancel={() => {
        const d = dragRef.current;
        if (d) window.clearTimeout(d.timer);
        if (d?.resume) connection.send({ type: 'play' });
        dragRef.current = undefined;
        setDrag(undefined);
      }}
      onPointerLeave={() => setHover(undefined)}
    >
      {/* how much happened when */}
      {heat?.length ? (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-3.5"
          data-testid="excitement"
          aria-hidden
        >
          {heat.map((b) => (
            <span
              key={b.t}
              className="absolute bottom-0 rounded-t-[1px]"
              style={{
                left: pct(b.t),
                width: `max(1px, calc(${pct(b.end)} - ${pct(b.t)} - 1px))`,
                height: `${Math.max(8, b.score * 100)}%`,
                background: 'var(--accent)',
                opacity: 0.15 + b.score * 0.75,
              }}
            />
          ))}
        </div>
      ) : null}
      {/* note markers */}
      {markers?.notes.map((n, i) => (
        <span
          key={i}
          title={n.text}
          className="absolute top-[14px] size-0 -translate-x-1/2 border-x-4 border-t-[6px] border-x-transparent"
          style={{ left: pct(n.t), borderTopColor: NOTE_COLOR[n.kind] }}
        />
      ))}
      {/* track */}
      <div className="absolute inset-x-0 top-5 h-2 overflow-hidden rounded-full bg-surface-3 transition-[height,top] group-data-[dragging]:top-[19px] group-data-[dragging]:h-2.5">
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
      {/* chapters */}
      {chapters.map((c) => (
        <span
          key={`${c.kind}-${c.t}`}
          data-testid="chapter-tick"
          className="pointer-events-none absolute top-4 h-4 w-0.5 -translate-x-1/2 rounded-full bg-ink-1/70"
          style={{ left: pct(c.t) }}
        />
      ))}
      {/* moments */}
      {moments.length <= 400
        ? moments.map((m) => (
            <span
              key={`${m.kind}-${m.t}-${m.cars[0] ?? ''}`}
              data-testid="moment-tick"
              className="pointer-events-none absolute top-[21px] size-1.5 -translate-x-1/2 rounded-full ring-1 ring-page"
              style={{ left: pct(m.t), background: COLOR[m.kind] }}
            />
          ))
        : null}
      {/* lap ticks */}
      {laps.map((l) => (
        <span
          key={l.lap}
          className="absolute top-[30px] h-1.5 w-px"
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
        className="scrub-knob absolute top-4 size-4 -translate-x-1/2 rounded-full border-2 border-page bg-ink-1 shadow transition-transform group-data-[dragging]:scale-125"
        style={{ left: pct(shown) }}
      />
      {tip !== undefined ? (
        <span
          data-testid="scrubber-tip"
          className="pointer-events-none absolute -top-9 z-10 flex flex-col rounded-md border border-line bg-surface-1 px-2 py-1 text-[0.6875rem] whitespace-nowrap shadow-lg"
          style={{ left: pct(tip.t), transform: `translateX(-${tipShift}%)` }}
        >
          <span className="flex items-center gap-1.5 tabular">
            <span className="font-semibold">{formatClock(Math.abs(tip.t - sessionStart))}</span>
            {tipLap !== undefined ? (
              <span className="text-ink-3">{t('replay.lap', { lap: tipLap })}</span>
            ) : null}
            {tipChapter ? <span className="text-ink-3">· {chapterName(t, tipChapter)}</span> : null}
            {drag && drag.fine < 1 ? (
              <span className="rounded bg-accent px-1 text-[0.625rem] font-semibold text-white">
                {t('replay.fine', { factor: drag.fine === 0.25 ? '¼' : '⅒' })}
              </span>
            ) : null}
          </span>
          {tip.moment && TipIcon ? (
            <span className="flex items-center gap-1.5">
              <TipIcon size={11} style={{ color: COLOR[tip.moment.kind] }} aria-hidden />
              {momentText(t, tip.moment)}
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
