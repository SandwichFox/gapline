// Names for the numbers in F1 25's telemetry (EA's spec, appendices).

export interface GameTrackInfo {
  circuit: string;
  /** The Grand Prix held there. */
  gp: string;
  country: string;
  /** The real circuit, as F1's circuit key and a season of it on MultiViewer, for the map. */
  f1?: { key: number; year: number };
}

export const TRACKS: Record<number, GameTrackInfo> = {
  0: {
    circuit: 'Albert Park',
    gp: 'Australian Grand Prix',
    country: 'Australia',
    f1: { key: 10, year: 2025 },
  },
  1: { circuit: 'Paul Ricard', gp: 'French Grand Prix', country: 'France', f1: { key: 28, year: 2022 } },
  2: { circuit: 'Shanghai', gp: 'Chinese Grand Prix', country: 'China', f1: { key: 49, year: 2025 } },
  3: { circuit: 'Sakhir', gp: 'Bahrain Grand Prix', country: 'Bahrain', f1: { key: 63, year: 2025 } },
  4: { circuit: 'Catalunya', gp: 'Spanish Grand Prix', country: 'Spain', f1: { key: 15, year: 2025 } },
  5: { circuit: 'Monaco', gp: 'Monaco Grand Prix', country: 'Monaco', f1: { key: 22, year: 2025 } },
  6: { circuit: 'Montréal', gp: 'Canadian Grand Prix', country: 'Canada', f1: { key: 23, year: 2025 } },
  7: {
    circuit: 'Silverstone',
    gp: 'British Grand Prix',
    country: 'Great Britain',
    f1: { key: 2, year: 2025 },
  },
  8: { circuit: 'Hockenheim', gp: 'German Grand Prix', country: 'Germany', f1: { key: 34, year: 2019 } },
  9: { circuit: 'Hungaroring', gp: 'Hungarian Grand Prix', country: 'Hungary', f1: { key: 4, year: 2025 } },
  10: {
    circuit: 'Spa-Francorchamps',
    gp: 'Belgian Grand Prix',
    country: 'Belgium',
    f1: { key: 7, year: 2025 },
  },
  11: { circuit: 'Monza', gp: 'Italian Grand Prix', country: 'Italy', f1: { key: 39, year: 2025 } },
  12: {
    circuit: 'Marina Bay',
    gp: 'Singapore Grand Prix',
    country: 'Singapore',
    f1: { key: 61, year: 2025 },
  },
  13: { circuit: 'Suzuka', gp: 'Japanese Grand Prix', country: 'Japan', f1: { key: 46, year: 2025 } },
  14: {
    circuit: 'Yas Marina',
    gp: 'Abu Dhabi Grand Prix',
    country: 'United Arab Emirates',
    f1: { key: 70, year: 2025 },
  },
  15: {
    circuit: 'Circuit of the Americas',
    gp: 'United States Grand Prix',
    country: 'United States',
    f1: { key: 9, year: 2025 },
  },
  16: { circuit: 'Interlagos', gp: 'São Paulo Grand Prix', country: 'Brazil', f1: { key: 14, year: 2025 } },
  17: {
    circuit: 'Red Bull Ring',
    gp: 'Austrian Grand Prix',
    country: 'Austria',
    f1: { key: 19, year: 2025 },
  },
  18: { circuit: 'Sochi', gp: 'Russian Grand Prix', country: 'Russia', f1: { key: 79, year: 2021 } },
  19: {
    circuit: 'Mexico City',
    gp: 'Mexico City Grand Prix',
    country: 'Mexico',
    f1: { key: 65, year: 2025 },
  },
  20: { circuit: 'Baku', gp: 'Azerbaijan Grand Prix', country: 'Azerbaijan', f1: { key: 144, year: 2025 } },
  21: { circuit: 'Sakhir (short)', gp: 'Bahrain Grand Prix', country: 'Bahrain' },
  22: { circuit: 'Silverstone (short)', gp: 'British Grand Prix', country: 'Great Britain' },
  23: {
    circuit: 'Circuit of the Americas (short)',
    gp: 'United States Grand Prix',
    country: 'United States',
  },
  24: { circuit: 'Suzuka (short)', gp: 'Japanese Grand Prix', country: 'Japan' },
  25: { circuit: 'Hanoi', gp: 'Vietnamese Grand Prix', country: 'Vietnam' },
  26: { circuit: 'Zandvoort', gp: 'Dutch Grand Prix', country: 'Netherlands', f1: { key: 55, year: 2025 } },
  27: { circuit: 'Imola', gp: 'Emilia Romagna Grand Prix', country: 'Italy', f1: { key: 6, year: 2025 } },
  28: { circuit: 'Portimão', gp: 'Portuguese Grand Prix', country: 'Portugal', f1: { key: 147, year: 2021 } },
  29: {
    circuit: 'Jeddah',
    gp: 'Saudi Arabian Grand Prix',
    country: 'Saudi Arabia',
    f1: { key: 149, year: 2025 },
  },
  30: { circuit: 'Miami', gp: 'Miami Grand Prix', country: 'United States', f1: { key: 151, year: 2025 } },
  31: {
    circuit: 'Las Vegas',
    gp: 'Las Vegas Grand Prix',
    country: 'United States',
    f1: { key: 152, year: 2025 },
  },
  32: { circuit: 'Lusail', gp: 'Qatar Grand Prix', country: 'Qatar', f1: { key: 150, year: 2025 } },
  39: {
    circuit: 'Silverstone (reverse)',
    gp: 'British Grand Prix',
    country: 'Great Britain',
    f1: { key: 2, year: 2025 },
  },
  40: {
    circuit: 'Red Bull Ring (reverse)',
    gp: 'Austrian Grand Prix',
    country: 'Austria',
    f1: { key: 19, year: 2025 },
  },
  41: {
    circuit: 'Zandvoort (reverse)',
    gp: 'Dutch Grand Prix',
    country: 'Netherlands',
    f1: { key: 55, year: 2025 },
  },
};

export const trackOf = (id: number): GameTrackInfo =>
  TRACKS[id] ?? { circuit: `Track ${id}`, gp: `Track ${id}`, country: '' };

/** Teams by id (F1 25), with the colours of their cars as F1's feed gives them. */
export const TEAMS: Record<number, { name: string; colour: string }> = {
  0: { name: 'Mercedes', colour: '27F4D2' },
  1: { name: 'Ferrari', colour: 'E80020' },
  2: { name: 'Red Bull Racing', colour: '3671C6' },
  3: { name: 'Williams', colour: '64C4FF' },
  4: { name: 'Aston Martin', colour: '229971' },
  5: { name: 'Alpine', colour: '0093CC' },
  6: { name: 'Racing Bulls', colour: '6692FF' },
  7: { name: 'Haas F1 Team', colour: 'B6BABD' },
  8: { name: 'McLaren', colour: 'FF8000' },
  9: { name: 'Kick Sauber', colour: '52E252' },
  41: { name: 'F1 Generic', colour: '9CA3AF' },
  104: { name: 'F1 Custom Team', colour: '9CA3AF' },
  129: { name: 'Konnersport', colour: '27F4D2' },
  142: { name: 'APXGP ’24', colour: '1F1F1F' },
  154: { name: 'APXGP ’25', colour: '1F1F1F' },
  155: { name: 'Konnersport ’24', colour: '27F4D2' },
  185: { name: 'Mercedes ’24', colour: '27F4D2' },
  186: { name: 'Ferrari ’24', colour: 'E80020' },
  187: { name: 'Red Bull Racing ’24', colour: '3671C6' },
  188: { name: 'Williams ’24', colour: '64C4FF' },
  189: { name: 'Aston Martin ’24', colour: '229971' },
  190: { name: 'Alpine ’24', colour: 'FF87BC' },
  191: { name: 'RB ’24', colour: '6692FF' },
  192: { name: 'Haas ’24', colour: 'B6BABD' },
  193: { name: 'McLaren ’24', colour: 'FF8000' },
  194: { name: 'Sauber ’24', colour: '52E252' },
};

export type GameSessionType = 'Practice' | 'Qualifying' | 'Race';

/** A session's name and type, as F1's feed would call it. */
export function sessionOf(
  type: number,
  weekend: number[],
): { name: string; type: GameSessionType; part?: number } {
  // In a sprint weekend the first race is the sprint.
  const sprintWeekend = weekend.some((s) => s >= 10 && s <= 14) && weekend.includes(16);
  if (type >= 1 && type <= 3) return { name: `Practice ${type}`, type: 'Practice' };
  if (type === 4) return { name: 'Short Practice', type: 'Practice' };
  if (type >= 5 && type <= 7) return { name: 'Qualifying', type: 'Qualifying', part: type - 4 };
  if (type === 8) return { name: 'Short Qualifying', type: 'Qualifying' };
  if (type === 9) return { name: 'One-Shot Qualifying', type: 'Qualifying' };
  if (type >= 10 && type <= 12) return { name: 'Sprint Shootout', type: 'Qualifying', part: type - 9 };
  if (type === 13) return { name: 'Short Sprint Shootout', type: 'Qualifying' };
  if (type === 14) return { name: 'One-Shot Sprint Shootout', type: 'Qualifying' };
  if (type === 15) return { name: sprintWeekend ? 'Sprint' : 'Race', type: 'Race' };
  if (type === 16) return { name: sprintWeekend ? 'Race' : 'Race 2', type: 'Race' };
  if (type === 17) return { name: 'Race 3', type: 'Race' };
  if (type === 18) return { name: 'Time Trial', type: 'Practice' };
  return { name: 'Session', type: 'Practice' };
}

/** Visual compounds as F1's feed names them. */
export const VISUAL_COMPOUND: Record<number, string> = {
  16: 'SOFT',
  17: 'MEDIUM',
  18: 'HARD',
  7: 'INTERMEDIATE',
  8: 'WET',
  // F1 classic and F2
  9: 'SOFT',
  10: 'WET',
  15: 'WET',
  19: 'SOFT',
  20: 'SOFT',
  21: 'MEDIUM',
  22: 'HARD',
};

/** Actual compounds (the C-number of the Pirelli range). */
export const ACTUAL_COMPOUND: Record<number, string> = {
  16: 'C5',
  17: 'C4',
  18: 'C3',
  19: 'C2',
  20: 'C1',
  21: 'C0',
  22: 'C6',
  7: 'INTER',
  8: 'WET',
};

/** Result statuses that end a car's session. */
export const OUT = new Set([4, 5, 6, 7]);

/** Penalties (PENA events), and how race control would word them. */
export const PENALTY = {
  driveThrough: 0,
  stopGo: 1,
  grid: 2,
  reminder: 3,
  time: 4,
  warning: 5,
  disqualified: 6,
  retired: 16,
} as const;

/** Lap invalidations (10–15). */
export const isLapInvalidation = (type: number) => type >= 10 && type <= 15;

const INFRINGEMENTS = [
  'Blocking by slow driving',
  'Blocking by wrong way driving',
  'Reversing off the start line',
  'Big collision',
  'Small collision',
  'Collision failed to hand back position single',
  'Collision failed to hand back position multiple',
  'Corner cutting gained time',
  'Corner cutting overtake single',
  'Corner cutting overtake multiple',
  'Crossed pit exit lane',
  'Ignoring blue flags',
  'Ignoring yellow flags',
  'Ignoring drive through',
  'Too many drive throughs',
  'Drive through reminder serve within n laps',
  'Drive through reminder serve this lap',
  'Pit lane speeding',
  'Parked for too long',
  'Ignoring tyre regulations',
  'Too many penalties',
  'Multiple warnings',
  'Approaching disqualification',
  'Tyre regulations select single',
  'Tyre regulations select multiple',
  'Lap invalidated corner cutting',
  'Lap invalidated running wide',
  'Corner cutting ran wide gained time minor',
  'Corner cutting ran wide gained time significant',
  'Corner cutting ran wide gained time extreme',
  'Lap invalidated wall riding',
  'Lap invalidated flashback used',
  'Lap invalidated reset to track',
  'Blocking the pitlane',
  'Jump start',
  'Safety car to car collision',
  'Safety car illegal overtake',
  'Safety car exceeding allowed pace',
  'Virtual safety car exceeding allowed pace',
  'Formation lap below allowed speed',
  'Formation lap parking',
  'Retired mechanical failure',
  'Retired terminally damaged',
  'Safety car falling too far back',
  'Black flag timer',
  'Unserved stop go penalty',
  'Unserved drive through penalty',
  'Engine component change',
  'Gearbox change',
  'Parc fermé change',
  'League grid penalty',
  'Retry penalty',
  'Illegal time gain',
  'Mandatory pitstop',
  'Attribute assigned',
];

/** Infringements in race control's own words where it has them (so they get translated too). */
const AS_RACE_CONTROL: Record<number, string> = {
  0: 'DRIVING UNNECESSARILY SLOWLY',
  3: 'CAUSING A COLLISION',
  4: 'CAUSING A COLLISION',
  7: 'LEAVING THE TRACK AND GAINING AN ADVANTAGE',
  8: 'LEAVING THE TRACK AND GAINING AN ADVANTAGE',
  9: 'LEAVING THE TRACK AND GAINING AN ADVANTAGE',
  10: 'CROSSING THE PIT EXIT LINE',
  12: 'FAILING TO SLOW FOR YELLOW FLAGS',
  17: 'PIT LANE SPEEDING',
  25: 'TRACK LIMITS',
  26: 'TRACK LIMITS',
  27: 'TRACK LIMITS',
  28: 'TRACK LIMITS',
  29: 'TRACK LIMITS',
  34: 'JUMP START',
  36: 'OVERTAKING UNDER SAFETY CAR',
  37: 'SAFETY CAR INFRINGEMENT',
  38: 'VSC INFRINGEMENT',
  43: 'SAFETY CAR INFRINGEMENT',
};

export const infringementText = (type: number): string =>
  AS_RACE_CONTROL[type] ?? (INFRINGEMENTS[type] ?? 'Infringement').toUpperCase();

/** Retirement reasons (RTMT, F1 25). */
export const RETIREMENT: Record<number, string> = {
  3: 'TERMINAL DAMAGE',
  6: 'BLACK FLAGGED',
  8: 'MECHANICAL FAILURE',
};
