// The time the maps draw their moving cars at, frame by frame.
//
// Position samples come a few times a second, in bursts and over a network, and the playback
// clock is set again from the server's every second, a few milliseconds off each time. Drawing
// the cars at "playback time minus a lag" therefore makes them jump with every clock message
// and stop whenever the newest sample is used up before the next burst arrives. This clock runs
// on its own instead: it moves with the wall clock at the playback speed, and only slews (by a
// small share of the speed) towards where it ought to be, so the cars never jump or stall.

/** What the clock sees each frame. */
export interface CarClockInput {
  /** The frame's time, in performance.now() milliseconds. */
  wall: number;
  /** The playback time now. */
  now: number;
  /** The newest position sample's time (undefined: none yet). */
  newest: number | undefined;
  playing: boolean;
  speed: number;
}

/** How long the clock remembers how far the newest sample trailed playback time. */
const WINDOW_MS = 4000;
/**
 * The most the clock speeds up to catch up, or slows down to fall back, as a share of the
 * playback speed. Falling back is quicker: ahead of the samples, the cars would stop.
 */
const CATCH_UP = 0.1;
const FALL_BACK = 0.25;
/** After a jump, how much further back the clock starts, while it learns how the samples come. */
const START_BACK_MS = 400;

/**
 * A clock for the cars: each call (once a frame) gives the time to draw them at, or undefined
 * before there are samples. That is far enough behind the newest sample that the next one has
 * nearly always arrived before it is needed: behind by the most the samples trailed playback time
 * over the last few seconds, and a margin.
 */
export function createCarClock(): (input: CarClockInput) => number | undefined {
  let t: number | undefined;
  let last: number | undefined;
  /** How far the newest sample trailed playback time, frame by frame: [wall, trail]. */
  const trail: [number, number][] = [];
  return ({ wall, now, newest, playing, speed }) => {
    if (newest === undefined || !Number.isFinite(newest)) return (t = undefined);
    const dt = last === undefined ? 0 : Math.min(1000, Math.max(0, wall - last));
    last = wall;
    const pace = Math.max(1, speed);
    trail.push([wall, Math.max(0, now - newest)]);
    while (trail.length > 1 && trail[0]![0] < wall - WINDOW_MS) trail.shift();
    let peak = 0;
    for (const [, d] of trail) peak = Math.max(peak, d);
    const target = now - peak - 100 * pace;
    // Paused: where it ought to be. Far off (a seek, a stalled feed, the first frame): straight
    // there, a little further back.
    if (!playing) return (t = target);
    if (t === undefined || Math.abs(target - t) > 1500 * pace) return (t = target - START_BACK_MS * pace);
    t += dt * speed;
    const ease = (target - t) * (1 - Math.exp(-dt / 1000));
    t += Math.max(-dt * speed * FALL_BACK, Math.min(dt * speed * CATCH_UP, ease));
    return t;
  };
}
