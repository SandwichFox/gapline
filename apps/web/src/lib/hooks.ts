import { useEffect, useState } from 'react';
import { playbackNow, useSession } from './store';

/** Playback time, re-rendering every `intervalMs`. */
export function usePlaybackNow(intervalMs = 1000): number {
  const clock = useSession((s) => s.clock);
  const [now, setNow] = useState(() => playbackNow(clock));
  useEffect(() => {
    setNow(playbackNow(clock));
    if (!clock.playing) return;
    const id = setInterval(() => setNow(playbackNow(clock)), intervalMs);
    return () => clearInterval(id);
  }, [clock, intervalMs]);
  return now;
}

/** Wall clock, re-rendering every `intervalMs`. */
export function useWallNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Width of an element in CSS pixels, tracked with a ResizeObserver. */
export function useElementWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    // Elements in pop-out windows are observed with their own window's ResizeObserver.
    const RO = el.ownerDocument.defaultView?.ResizeObserver ?? ResizeObserver;
    const ro = new RO(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, width];
}

/** Size of an element in CSS pixels. */
export function useElementSize<T extends HTMLElement>(): [
  (el: T | null) => void,
  { width: number; height: number },
] {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return;
    const RO = el.ownerDocument.defaultView?.ResizeObserver ?? ResizeObserver;
    const ro = new RO(([entry]) =>
      setSize({ width: Math.floor(entry!.contentRect.width), height: Math.floor(entry!.contentRect.height) }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size];
}
