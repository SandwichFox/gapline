// A stream overlay: one widget (/overlay/leaderboard …) or several on a full-screen canvas
// (/overlay?w=…), on a transparent page for an OBS browser source. It follows the dashboard of the
// browser whose overlay key it carries, or plays a session of its own.

import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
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
            {/* zoom, unlike a transform, takes up the new size: stacked widgets don't overlap. */}
            {here.map((w) => (
              <div key={w} data-testid={`ov-size-${w}`} style={o.sizes[w] ? { zoom: o.sizes[w] } : undefined}>
                <OverlayWidget widget={w} o={o} />
              </div>
            ))}
          </div>
        ) : null;
      })}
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
    // Glass at its clearest setting reads well over video; there is nothing behind it to blur.
    applyAppearance(
      root,
      {
        ...DEFAULT_APPEARANCE,
        design: o.design,
        accent: o.accent,
        radius: o.radius,
        glass: 0,
        refraction: false,
      },
      [],
    );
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
