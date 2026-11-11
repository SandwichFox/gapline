// The fictional drivers and helpers shared by the synthetic demo sessions.

/** Meeting key of the demo weekend; real F1 meeting keys are far below it. */
export const DEMO_MEETING_KEY = 990001;

export const DRIVERS = [
  {
    num: '4',
    tla: 'RIV',
    country: 'ESP',
    first: 'Alex',
    last: 'Rivera',
    team: 'Aurora Racing',
    colour: '3671C6',
    pace: 0,
  },
  {
    num: '11',
    tla: 'KOV',
    country: 'AUT',
    first: 'Mira',
    last: 'Kovac',
    team: 'Aurora Racing',
    colour: '3671C6',
    pace: 250,
  },
  {
    num: '7',
    tla: 'DUB',
    country: 'FRA',
    first: 'Jules',
    last: 'Dubois',
    team: 'Comet GP',
    colour: 'E8002D',
    pace: 120,
  },
  {
    num: '21',
    tla: 'SAN',
    country: 'BRA',
    first: 'Teo',
    last: 'Santos',
    team: 'Comet GP',
    colour: 'E8002D',
    pace: 380,
  },
  {
    num: '16',
    tla: 'HAL',
    country: 'SWE',
    first: 'Ines',
    last: 'Halvorsen',
    team: 'Nimbus F1',
    colour: '27F4D2',
    pace: 300,
  },
  {
    num: '33',
    tla: 'OKA',
    country: 'GBR',
    first: 'Ren',
    last: 'Okafor',
    team: 'Nimbus F1',
    colour: '27F4D2',
    pace: 520,
  },
  {
    num: '9',
    tla: 'BRE',
    country: 'GER',
    first: 'Noah',
    last: 'Brenner',
    team: 'Vortex',
    colour: 'FF8000',
    pace: 450,
  },
  {
    num: '28',
    tla: 'LUN',
    country: 'DEN',
    first: 'Ada',
    last: 'Lund',
    team: 'Vortex',
    colour: 'FF8000',
    pace: 600,
  },
  {
    num: '50',
    tla: 'VAL',
    country: 'MEX',
    first: 'Sol',
    last: 'Valdez',
    team: 'Zephyr',
    colour: '229971',
    pace: 800,
  },
  {
    num: '62',
    tla: 'MAR',
    country: 'ITA',
    first: 'Eli',
    last: 'Marchetti',
    team: 'Zephyr',
    colour: '229971',
    pace: 950,
  },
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

/** Circuit key of the demo track; real circuit keys are far below it. */
export const DEMO_CIRCUIT_KEY = 990;

const OVAL = { a: 10_000, b: 6_000, points: 400 };

/**
 * Where a car is after `frac` of a lap of the demo track, an oval of about 5.2 km in the feed's
 * units (1/10 m), starting at the line on the bottom straight and running anticlockwise.
 */
export function demoTrackPoint(frac: number): { x: number; y: number } {
  const theta = -Math.PI / 2 + ((frac % 1) + 1) * 2 * Math.PI;
  return { x: Math.round(OVAL.a * Math.cos(theta)), y: Math.round(OVAL.b * Math.sin(theta)) };
}

/** The demo track in MultiViewer's format: outline, corners, marshal sectors and mini-sectors. */
export function demoCircuit() {
  const n = OVAL.points;
  const outline = Array.from({ length: n + 1 }, (_, i) => demoTrackPoint(i / n));
  const point = (frac: number, number: number) => {
    const p = demoTrackPoint(frac);
    // Outward from the oval's centre, for corner labels.
    const angle = (Math.atan2(p.y / OVAL.b, p.x / OVAL.a) * 180) / Math.PI;
    return { number, angle, length: Math.round(frac * 51_800), trackPosition: p };
  };
  return {
    circuitKey: DEMO_CIRCUIT_KEY,
    circuitName: 'Demo Circuit',
    x: outline.map((p) => p.x),
    y: outline.map((p) => p.y),
    rotation: 0,
    corners: [0.2, 0.32, 0.68, 0.8].map((f, i) => point(f, i + 1)),
    marshalSectors: Array.from({ length: 10 }, (_, i) => point(i / 10, i + 1)),
    marshalLights: [],
    // Seven mini-sectors per sector, as in the demo timing.
    miniSectorsIndexes: Array.from({ length: 21 }, (_, j) => Math.round((n * (j + 1)) / 21)),
  };
}
