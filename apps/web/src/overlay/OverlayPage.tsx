// A stream overlay: one widget (/overlay/leaderboard …) or several on a full-screen canvas
// (/overlay?w=…), on a transparent page for an OBS browser source. It follows the dashboard of the
// browser whose overlay key it carries, or plays a session of its own.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { replayActions } from '../components/ReplayControls';
import { applyLanguage } from '../i18n';
import { applyAppearance, DEFAULT_APPEARANCE } from '../lib/appearance';
import { connection } from '../lib/connection';
import { useSession } from '../lib/store';
import {
  parseOverlay,
  POSITIONS,
  WIDGETS,
  type OverlayOptions,
  type OverlaySource,
  type Widget,
} from './params';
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
            {o.cycle && here.length > 1 ? (
              <Turns widgets={here} o={o} />
            ) : (
              here.map((w) => <Sized key={w} widget={w} o={o} />)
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
 * Widgets on one spot taking turns, each for `o.cycle` seconds. One with nothing to show (no
 * fight, no timed lap, no message) is passed over, and gives way at once when it runs out. The
 * others stay mounted, out of sight, so they keep up with the session.
 */
function Turns({ widgets, o }: { widgets: Widget[]; o: OverlayOptions }) {
  const box = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState(0);
  const at = useRef({ turn: 0, since: Date.now() });
  const key = widgets.join();
  useEffect(() => {
    const id = setInterval(() => {
      const els = [...(box.current?.children ?? [])] as HTMLElement[];
      // Out of turn a widget is laid out but hidden, so its size still says whether it has content.
      const has = els.map((el) => el.offsetHeight > 0);
      const { turn: now, since } = at.current;
      if (has[now] && Date.now() - since < o.cycle * 1000) return;
      const next = has.findIndex((_, k) => has[(now + 1 + k) % has.length]);
      if (next < 0) return;
      const i = (now + 1 + next) % has.length;
      if (i === now) return;
      at.current = { turn: i, since: Date.now() };
      setTurn(i);
    }, 500);
    return () => clearInterval(id);
  }, [key, o.cycle]);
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
    else if (s.kind === 'replay') connection.open({ type: 'join-replay', sessionId: s.id });
    else connection.open({ type: 'join-live', delayMs: s.delayMs });
    return () => connection.close();
  }, [id]);

  // A replay of its own may start at a lap, once the server has said where the laps are.
  const markers = useSession((s) => s.markers);
  const applied = useRef(false);
  useEffect(() => {
    if (source.kind !== 'replay' || !source.lap || !markers || applied.current) return;
    applied.current = true;
    replayActions.seekToLap(source.lap);
  }, [markers, source]);
}
