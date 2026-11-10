// A stream overlay: one widget (/overlay/leaderboard …) or several on a full-screen canvas
// (/overlay?w=…), on a transparent page for an OBS browser source. It follows the dashboard of the
// browser whose overlay key it carries, or plays a session of its own.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { applyLanguage } from '../i18n';
import { applyAppearance, DEFAULT_APPEARANCE } from '../lib/ui/appearance';
import { connection } from '../lib/session/connection';
import { useSession } from '../lib/session/store';
import {
  parseOverlay,
  POSITIONS,
  WIDGETS,
  type OverlayOptions,
  type OverlaySource,
  type Widget,
} from './params';
import { DWELL_MS, nextTurn, spotParts, URGENCY } from './turns';
import { OverlayWidget } from './widgets';

export function OverlayPage() {
  const { widget } = useParams();
  const [params] = useSearchParams();
  const o = useMemo(() => parseOverlay(params), [params]);
  useOverlayDocument(o);
  useOverlaySource(o.source);

  if (widget !== undefined) {
    const one = WIDGETS.find((w) => w === widget);
    if (!one) return null;
    return (
      <div className="ov-single" data-testid="overlay">
        <OverlayWidget widget={one} o={o} />
      </div>
    );
  }
  return (
    <div
      className="ov-screen"
      data-testid="overlay"
      // The distance from the edge grows with ?scale= like the rest.
      style={{ '--ov-edge': `${o.edge / 16}rem` } as CSSProperties}
    >
      {POSITIONS.map((pos) => {
        const here = WIDGETS.filter((w): w is Widget => o.layout[w] === pos);
        return here.length ? (
          <div key={pos} className={`ov-slot ov-${pos}`} data-testid={`ov-slot-${pos}`}>
            {/* Taking turns or chosen automatically, the session bar, the messages and the pit stops
                keep their place beside whichever of the others shows. */}
            {(o.cycle || o.auto ? spotParts(here) : here).map((part) =>
              Array.isArray(part) ? (
                <Turns key={part.join()} widgets={part} o={o} />
              ) : (
                <Sized key={part} widget={part} o={o} />
              ),
            )}
          </div>
        ) : null;
      })}
    </div>
  );
}

/** A widget at its size. (zoom, unlike a transform, takes up the new size: stacked widgets don't overlap.) */
function Sized({ widget, o, active }: { widget: Widget; o: OverlayOptions; active?: boolean }) {
  return (
    <div
      data-testid={`ov-size-${widget}`}
      data-turn={active === undefined ? undefined : active ? 'on' : 'off'}
      className={active === false ? 'ov-turn-off' : active ? 'ov-turn-on' : undefined}
      style={o.sizes[widget] ? { zoom: o.sizes[widget] } : undefined}
    >
      <OverlayWidget widget={widget} o={o} />
    </div>
  );
}

/**
 * Widgets on one spot, one at a time. Taking turns, each shows for `o.cycle` seconds; one with
 * nothing to show (no fight, no timed lap, no message) is passed over, and gives way at once when
 * it runs out. Automatically (`o.auto`), the one that matters most right now shows, as each
 * widget says on its root (data-urgency; see turns.ts). The others stay mounted, out of sight, so
 * they keep up with the session.
 */
function Turns({ widgets, o }: { widgets: Widget[]; o: OverlayOptions }) {
  const box = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState(0);
  const at = useRef({ turn: 0, since: Date.now() });
  const key = widgets.join();
  useEffect(() => {
    const rotateMs = (o.cycle || 15) * 1000;
    const id = setInterval(() => {
      const els = [...(box.current?.children ?? [])] as HTMLElement[];
      // Out of turn a widget is laid out but hidden, so its size still says whether it has content.
      const urgency = els.map((el) => {
        if (el.offsetHeight === 0) return 0;
        if (!o.auto) return 1;
        const root = el.firstElementChild as HTMLElement | null;
        return Number(root?.dataset.urgency ?? URGENCY.background);
      });
      const { turn: now, since } = at.current;
      const i = nextTurn(urgency, now, Date.now() - since, rotateMs, o.auto ? DWELL_MS : 0);
      if (i === now) return;
      at.current = { turn: i, since: Date.now() };
      setTurn(i);
    }, 500);
    return () => clearInterval(id);
  }, [key, o.cycle, o.auto]);
  return (
    <div ref={box} className="ov-turns">
      {widgets.map((w, i) => (
        <Sized key={w} widget={w} o={o} active={i === turn} />
      ))}
    </div>
  );
}

/** A transparent page in the overlay's look, language and size. */
function useOverlayDocument(o: OverlayOptions) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-overlay', '');
    root.setAttribute('data-theme', 'dark');
    root.setAttribute('data-look', o.look);
    // A page that says it is dark gets a dark canvas; an overlay's must stay see-through.
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', 'normal');
    applyAppearance(root, { ...DEFAULT_APPEARANCE, accent: o.accent, radius: o.radius });
    root.style.fontSize = `${16 * o.scale}px`;
    applyLanguage(o.lang);
  }, [o]);
}

function useOverlaySource(source: OverlaySource) {
  const id = JSON.stringify(source);
  useEffect(() => {
    // An overlay shows a session, it never offers one to follow.
    connection.setPublishing(false);
    const s = JSON.parse(id) as OverlaySource;
    if (s.kind === 'follow') connection.open({ type: 'follow', channel: s.key });
    else if (s.kind === 'replay')
      connection.open({ type: 'join-replay', sessionId: s.id, ...(s.paused ? { paused: true } : {}) });
    else connection.open({ type: 'join-live', delayMs: s.delayMs });
    return () => connection.close();
  }, [id]);

  // A replay of its own may start at a lap, once the server has said where the laps are, or at
  // its end, once it has said where that is.
  const markers = useSession((s) => s.markers);
  const range = useSession((s) => s.range);
  const applied = useRef(false);
  useEffect(() => {
    if (source.kind !== 'replay' || applied.current) return;
    if (source.at === 'end' && range) {
      applied.current = true;
      connection.send({ type: 'seek', t: range.end });
    } else if (source.lap && markers) {
      applied.current = true;
      const lap = markers.laps.find((l) => l.lap === source.lap);
      if (lap) connection.send({ type: 'seek', t: lap.t + (source.after ?? 0) * 1000 });
    }
  }, [markers, range, source]);
}
