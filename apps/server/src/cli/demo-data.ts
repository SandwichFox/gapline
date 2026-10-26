// The fictional drivers and helpers shared by the synthetic demo sessions.

/** Meeting key of the demo weekend; real F1 meeting keys are far below it. */
export const DEMO_MEETING_KEY = 990001;

export const DRIVERS = [
  { num: '4', tla: 'RIV', first: 'Alex', last: 'Rivera', team: 'Aurora Racing', colour: '3671C6', pace: 0 },
  { num: '11', tla: 'KOV', first: 'Mira', last: 'Kovac', team: 'Aurora Racing', colour: '3671C6', pace: 250 },
  { num: '7', tla: 'DUB', first: 'Jules', last: 'Dubois', team: 'Comet GP', colour: 'E8002D', pace: 120 },
  { num: '21', tla: 'SAN', first: 'Teo', last: 'Santos', team: 'Comet GP', colour: 'E8002D', pace: 380 },
  { num: '16', tla: 'HAL', first: 'Ines', last: 'Halvorsen', team: 'Nimbus F1', colour: '27F4D2', pace: 300 },
  { num: '33', tla: 'OKA', first: 'Ren', last: 'Okafor', team: 'Nimbus F1', colour: '27F4D2', pace: 520 },
  { num: '9', tla: 'BRE', first: 'Noah', last: 'Brenner', team: 'Vortex', colour: 'FF8000', pace: 450 },
  { num: '28', tla: 'LUN', first: 'Ada', last: 'Lund', team: 'Vortex', colour: 'FF8000', pace: 600 },
  { num: '50', tla: 'VAL', first: 'Sol', last: 'Valdez', team: 'Zephyr', colour: '229971', pace: 800 },
  { num: '62', tla: 'MAR', first: 'Eli', last: 'Marchetti', team: 'Zephyr', colour: '229971', pace: 950 },
];

export function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
