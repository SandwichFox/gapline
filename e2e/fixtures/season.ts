import type {
  PitStopsResponse,
  SeasonResponse,
  SeasonResult,
  SeasonRound,
  StandingsResponse,
} from '../../packages/core/src/protocol/api';

// A small season for the season page and the standings charts: three rounds raced (the second
// with a sprint), one to come. Final order: VER 66, LEC 64, NOR 59, HAM 34, PIA 27, RUS 23.

const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const SPRINT = [8, 7, 6, 5, 4, 3, 2, 1];
const TEAM: Record<string, string> = {
  verstappen: 'red_bull',
  norris: 'mclaren',
  piastri: 'mclaren',
  leclerc: 'ferrari',
  hamilton: 'ferrari',
  russell: 'mercedes',
};

/** Results in finishing order; "R", "W" or "D" for a retirement, withdrawal or disqualification. */
function results(order: [string, string?][], table = POINTS): Record<string, SeasonResult> {
  return Object.fromEntries(
    order.map(([id, text], i) => {
      const pos = text ? undefined : i + 1;
      const outcome = !text ? 'finished' : text === 'R' ? 'dnf' : text === 'W' ? 'dns' : 'dsq';
      return [
        id,
        { pos, text: text ?? String(i + 1), outcome, points: pos ? (table[i] ?? 0) : 0, team: TEAM[id]! },
      ];
    }),
  );
}

/** Qualifying in order, the first `q3` through to Q3 and the next `q2` to Q2. */
function quali(order: string[], q3 = 3, q2 = 2): NonNullable<SeasonRound['quali']> {
  return Object.fromEntries(
    order.map((id, i) => [id, { pos: i + 1, reached: i < q3 ? 3 : i < q3 + q2 ? 2 : 1 }] as const),
  );
}

export function seasonFixture(year: number): SeasonResponse {
  return {
    year,
    drivers: [
      { id: 'verstappen', name: 'Max Verstappen', code: 'VER', team: 'red_bull', color: '#3671C6' },
      { id: 'norris', name: 'Lando Norris', code: 'NOR', team: 'mclaren', color: '#FF8000' },
      { id: 'piastri', name: 'Oscar Piastri', code: 'PIA', team: 'mclaren', color: '#FF8000' },
      {
        id: 'leclerc',
        name: 'Charles Leclerc',
        code: 'LEC',
        team: 'ferrari',
        color: '#E8002D',
        nationality: 'Monegasque',
      },
      { id: 'hamilton', name: 'Lewis Hamilton', code: 'HAM', team: 'ferrari', color: '#E8002D' },
      { id: 'russell', name: 'George Russell', code: 'RUS', team: 'mercedes', color: '#27F4D2' },
    ],
    teams: [
      { id: 'red_bull', name: 'Red Bull', color: '#3671C6' },
      { id: 'mclaren', name: 'McLaren', color: '#FF8000' },
      { id: 'ferrari', name: 'Ferrari', color: '#E8002D', nationality: 'Italian' },
      { id: 'mercedes', name: 'Mercedes', color: '#27F4D2' },
    ],
    rounds: [
      {
        round: 1,
        name: 'Bahrain Grand Prix',
        date: `${year}-03-02`,
        pole: 'norris',
        podium: ['norris', 'verstappen', 'leclerc'],
        race: results([['norris'], ['verstappen'], ['leclerc'], ['piastri'], ['russell'], ['hamilton', 'R']]),
        quali: quali(['norris', 'verstappen', 'leclerc', 'piastri', 'hamilton', 'russell']),
      },
      {
        round: 2,
        name: 'Saudi Arabian Grand Prix',
        date: `${year}-03-09`,
        pole: 'leclerc',
        sprintPole: 'verstappen',
        sprintWinner: 'verstappen',
        podium: ['verstappen', 'leclerc', 'norris'],
        race: results([['verstappen'], ['leclerc'], ['norris'], ['hamilton'], ['piastri'], ['russell', 'W']]),
        quali: quali(['leclerc', 'verstappen', 'norris', 'hamilton', 'piastri', 'russell']),
        sprint: results(
          [['verstappen'], ['norris'], ['leclerc'], ['piastri'], ['hamilton'], ['russell']],
          SPRINT,
        ),
      },
      {
        round: 3,
        name: 'Australian Grand Prix',
        date: `${year}-03-23`,
        pole: 'leclerc',
        podium: ['leclerc', 'hamilton', 'verstappen'],
        race: results([['leclerc'], ['hamilton'], ['verstappen'], ['norris'], ['russell'], ['piastri', 'D']]),
        quali: quali(['leclerc', 'hamilton', 'verstappen', 'norris', 'russell', 'piastri']),
      },
      { round: 4, name: 'Japanese Grand Prix', date: `${year}-04-06`, podium: [], race: {} },
    ],
  };
}

export function standingsFixture(year: number): StandingsResponse {
  const row = (positionText: string, name: string, points: number, code: string, teamId: string) => ({
    id: name.split(' ')[1]!.toLowerCase(),
    position: Number(positionText),
    positionText,
    points,
    wins: 0,
    name,
    code,
    teamId,
  });
  const team = (positionText: string, id: string, name: string, points: number) => ({
    id,
    position: Number(positionText),
    positionText,
    points,
    wins: 0,
    name,
  });
  return {
    year,
    round: 3,
    drivers: [
      row('1', 'Max Verstappen', 66, 'VER', 'red_bull'),
      row('2', 'Charles Leclerc', 64, 'LEC', 'ferrari'),
    ],
    constructors: [team('1', 'ferrari', 'Ferrari', 98), team('2', 'mclaren', 'McLaren', 86)],
  };
}

const stop = (driver: string, duration: number, lap = 20) => ({ driver, lap, stop: 1, duration });

// Bahrain's pit lane is short (median 21 s), Jeddah's long (median 25 s) with one stop under a red flag.
export function pitStopsFixture(year: number): PitStopsResponse {
  return {
    year,
    rounds: [
      {
        round: 1,
        stops: [
          { ...stop('norris', 20.2), stationary: 2.3 },
          { ...stop('piastri', 20.5), stationary: 2.1 },
          { ...stop('leclerc', 21), stationary: 2.4 },
          stop('verstappen', 21.4),
          stop('russell', 22),
        ],
      },
      {
        round: 2,
        stops: [
          { ...stop('verstappen', 24.1), stationary: 2.2 },
          { ...stop('norris', 24.6), stationary: 9.8 },
          stop('leclerc', 25),
          stop('hamilton', 25.5),
          stop('russell', 26),
          stop('piastri', 70, 30),
        ],
      },
      { round: 3, stops: [] },
    ],
  };
}
