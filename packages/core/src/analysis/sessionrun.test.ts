import { describe, expect, it } from 'vitest';
import { keyMoments } from './moments';
import { selectRaceControl, selectYellowSectors } from '../state/selectors';
import { RUN_TAIL_MS, sessionRun, trimToRun } from './sessionrun';
import { applyEvents, createState } from '../state/state';
import type { FeedEvent } from '../state/types';

// Modelled on the 2026 Mexico City race's feed: F1 rehearsed its timing under the race's key the
// day before (test cars, a "TEST" message), FP3 began under it too, and on race day F1 reset the
// timing (an empty table as a keyframe) about an hour before the start.

const START = Date.UTC(2026, 10, 1, 20, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;
const SAT = START - 30 * HOUR;

const ev = (t: number, topic: FeedEvent['topic'], data: unknown, full = false): FeedEvent => ({
  t,
  topic,
  data,
  ...(full ? { full } : {}),
});
const status = (t: number, Status: string) => ev(t, 'SessionStatus', { Status, _kf: true });
const utc = (t: number) => new Date(t).toISOString().slice(0, 19);

const info = {
  Key: 11404,
  Name: 'Race',
  Type: 'Race',
  StartDate: '2026-11-01T14:00:00',
  GmtOffset: '-06:00:00',
  Meeting: { Name: 'Mexico City Grand Prix', Circuit: { Key: 65, ShortName: 'Mexico City' } },
};
const drivers = {
  '1': { RacingNumber: '1', Tla: 'NOR', Line: 1 },
  '236': { RacingNumber: '236', Tla: 'FM1', FullName: 'FOM TEST CAR 1', Line: 23 },
  _kf: true,
};
const gasly = { Utc: utc(SAT + 3 * HOUR + 6 * MIN), Category: 'Other', Message: 'CAR 10 (GAS) LAP DELETED' };
const yellow = {
  Utc: utc(SAT + 3 * HOUR + 12 * MIN),
  Category: 'Flag',
  Flag: 'YELLOW',
  Scope: 'Sector',
  Sector: 7,
  Message: 'YELLOW IN TRACK SECTOR 7',
};
const pitExit = {
  Utc: utc(START - 40 * MIN),
  Category: 'Flag',
  Flag: 'GREEN',
  Scope: 'Track',
  Message: 'GREEN LIGHT - PIT EXIT OPEN',
};

const feed: FeedEvent[] = [
  // The rehearsal.
  ev(SAT, 'SessionInfo', info, true),
  ev(SAT + 1000, 'DriverList', drivers),
  ev(SAT + 2000, 'TimingData', { Lines: {}, Withheld: false, _kf: true }),
  ev(SAT + 3000, 'WeatherData', { AirTemp: '16.6', TrackTemp: '23.5', _kf: true }),
  ev(SAT + 30 * MIN, 'LapCount', { CurrentLap: 1, TotalLaps: 56, _kf: true }),
  status(SAT + 37 * MIN, 'Started'),
  ev(SAT + 38 * MIN, 'RaceControlMessages', {
    Messages: [{ Utc: utc(SAT + 38 * MIN), Message: 'TEST' }],
    _kf: true,
  }),
  ev(SAT + 39 * MIN, 'TimingData', { Lines: { '236': { NumberOfLaps: 1, InPit: true } } }),
  ev(SAT + 40 * MIN, 'PitLaneTimeCollection', {
    PitTimes: { '236': { RacingNumber: '236', Duration: '40.4', Lap: '1' } },
    _kf: true,
  }),
  status(SAT + 42 * MIN, 'Finalised'),
  status(SAT + 61 * MIN, 'Ends'),
  // FP3 under the race's name.
  status(SAT + 3 * HOUR, 'Started'),
  ev(SAT + 3 * HOUR + 6 * MIN, 'RaceControlMessages', { Messages: [gasly], _kf: true }),
  ev(SAT + 3 * HOUR + 12 * MIN, 'RaceControlMessages', { Messages: { '1': yellow } }),
  ev(SAT + 3 * HOUR + 13 * MIN, 'TelemetryPos', { '10': [[SAT + 3 * HOUR + 13 * MIN, 1, 2, 3]] }),
  // Race day: F1 resets the timing.
  ev(START - 51 * MIN, 'TimingData', { Lines: {}, Withheld: false, _kf: true }),
  ev(START - 51 * MIN, 'LapCount', { CurrentLap: 1, TotalLaps: 71, _kf: true }),
  status(START - 51 * MIN + 500, 'Inactive'),
  ev(START - 51 * MIN + 6000, 'DriverList', { '1': { Line: 6 } }),
  // F1 keeps FP3's messages at the top of the race's list.
  ev(START - 40 * MIN, 'RaceControlMessages', { Messages: [gasly, yellow, pitExit], _kf: true }),
  status(START + 3 * MIN, 'Started'),
  ev(START + 4 * MIN, 'TimingData', { Lines: { '1': { NumberOfLaps: 1 } } }),
  status(START + 2 * HOUR + 20 * MIN, 'Finished'),
  status(START + 2 * HOUR + 35 * MIN, 'Ends'),
  ev(START + 2 * HOUR + 40 * MIN, 'Heartbeat', { Utc: utc(START + 2 * HOUR + 40 * MIN), _kf: true }),
  // Hours of heartbeats after the end.
  ev(START + 2 * HOUR + 55 * MIN, 'Heartbeat', { Utc: utc(START + 2 * HOUR + 55 * MIN), _kf: true }),
  ev(START + 20 * HOUR, 'Heartbeat', { Utc: utc(START + 20 * HOUR), _kf: true }),
];

const stateOf = (events: FeedEvent[]) => applyEvents(createState(), events);

describe('the session’s own run', () => {
  it('runs from F1’s last timing reset before the start to a little after the end', () => {
    expect(sessionRun(feed, START)).toEqual({
      from: START - 51 * MIN,
      reset: START - 51 * MIN,
      to: START + 2 * HOUR + 35 * MIN + RUN_TAIL_MS,
    });
  });

  it('drops the rehearsal, the other session and the hours after, and keeps who and where', () => {
    const run = trimToRun(feed, START);
    expect(run[0]!.t).toBe(START - 51 * MIN);
    expect(run[run.length - 1]!.t).toBe(START + 2 * HOUR + 40 * MIN);
    expect(run.some((e) => e.topic === 'TelemetryPos')).toBe(false);

    const s = stateOf(run);
    expect(s.derived.sessionStatusLog.map((x) => x.status)).toEqual([
      'Inactive',
      'Started',
      'Finished',
      'Ends',
    ]);
    expect(s.derived.sessionStatusLog[1]!.t).toBe(START + 3 * MIN);
    expect(s.topics.LapCount).toEqual({ CurrentLap: 1, TotalLaps: 71 });
    expect(Object.keys(s.topics.TimingData?.Lines ?? {})).toEqual(['1']);
    expect(s.derived.pitStops['236']).toBeUndefined();
    // Carried over the reset as they stood, with race day's changes on top.
    expect(s.topics.SessionInfo?.Key).toBe(11404);
    expect(s.topics.DriverList?.['1']).toMatchObject({ Tla: 'NOR', Line: 6 });
    expect(s.topics.WeatherData?.AirTemp).toBe('16.6');
    expect(keyMoments(s).some((m) => m.cars?.includes('236'))).toBe(false);
  });

  it('leaves another session’s race control messages out', () => {
    const s = stateOf(trimToRun(feed, START));
    expect(selectRaceControl(s).map((m) => m.Message)).toEqual(['GREEN LIGHT - PIT EXIT OPEN']);
    // Its place in F1's list is kept, so later updates still find it.
    expect(selectRaceControl(s)[0]!.id).toBe(2);
    expect(selectYellowSectors(s).size).toBe(0);
  });

  it('leaves a session that is only itself alone', () => {
    const quali = [
      ev(START - 12 * MIN, 'SessionInfo', info, true),
      ev(START - 12 * MIN, 'TimingData', { Lines: {}, _kf: true }),
      status(START, 'Started'),
      ev(START + MIN, 'TimingData', { Lines: { '1': { NumberOfLaps: 1 } } }),
      status(START + 70 * MIN, 'Ends'),
    ];
    expect(sessionRun(quali, START)).toBeUndefined();
    expect(trimToRun(quali, START)).toBe(quali);
  });

  it('starts an hour before the session goes live when the recording opened a day before', () => {
    // F1 moves its live timing to the race as soon as qualifying ends; a server that stays on
    // records the race's session from then on, and reconnects on race day bring only full states.
    const race = [
      ev(SAT, 'SessionInfo', info, true),
      ev(SAT, 'DriverList', drivers, true),
      ev(SAT, 'TimingData', { Lines: { '1': { Position: '1', Line: 1 } }, _kf: true }, true),
      ev(SAT, 'TrackStatus', { Status: '1', Message: 'AllClear', _kf: true }, true),
      status(SAT + 1000, 'Inactive'),
      ev(SAT + 2 * HOUR, 'TelemetryPos', { '1': [[SAT + 2 * HOUR, 1, 2, 3]] }),
      ev(SAT + 5 * HOUR, 'Heartbeat', { Utc: utc(SAT + 5 * HOUR), _kf: true }),
      ev(START - 2 * HOUR, 'TimingData', { Lines: { '1': { Position: '1', Line: 1 } }, _kf: true }, true),
      ev(START - 50 * MIN, 'RaceControlMessages', { Messages: [pitExit], _kf: true }),
      status(START, 'Started'),
      ev(START + MIN, 'TimingData', { Lines: { '1': { NumberOfLaps: 1 } } }),
      status(START + 2 * HOUR, 'Ends'),
    ];
    expect(sessionRun(race, START)).toEqual({ from: START - HOUR, reset: undefined, to: undefined });

    const run = trimToRun(race, START);
    expect(run[0]!.t).toBe(START - HOUR);
    expect(run.filter((e) => e.t === START - HOUR).every((e) => e.full)).toBe(true);
    expect(run.some((e) => e.topic === 'TelemetryPos')).toBe(false);
    // All of it as it stood an hour before: the timing table, the track and the messages too.
    const s = stateOf(run);
    expect(s.topics.TimingData?.Lines?.['1']).toMatchObject({ Position: '1', NumberOfLaps: 1 });
    expect(s.topics.TrackStatus?.Status).toBe('1');
    expect(s.topics.SessionInfo?.Key).toBe(11404);
    expect(s.derived.sessionStatusLog.map((x) => x.status)).toEqual(['Inactive', 'Started', 'Ends']);
    expect(selectRaceControl(s).map((m) => m.Message)).toEqual(['GREEN LIGHT - PIT EXIT OPEN']);
  });

  it('keeps a session whose start time is unknown whole', () => {
    // The first "Started" and "Ends" would be the rehearsal's.
    expect(sessionRun(feed, undefined)).toBeUndefined();
    expect(trimToRun(feed, undefined)).toBe(feed);
  });
});
