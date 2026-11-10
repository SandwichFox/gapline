import { describe, expect, it } from 'vitest';
import { detectAlerts } from './alerts';
import { applyEvents, createState, type F1State } from '../state/state';
import type { FeedEvent } from '../state/types';

const T0 = Date.UTC(2026, 9, 25, 20);
const ev = (s: number, topic: FeedEvent['topic'], data: unknown, full = false): FeedEvent => ({
  t: T0 + s * 1000,
  topic,
  data,
  ...(full ? { full } : {}),
});

const base = applyEvents(createState(), [
  ev(0, 'SessionInfo', { Key: 11396, Name: 'Race', Type: 'Race' }, true),
  ev(0, 'DriverList', { '63': { Tla: 'RUS' }, '43': { Tla: 'COL' }, '41': { Tla: 'LIN' } }, true),
  ev(0, 'TrackStatus', { Status: '1', Message: 'AllClear' }, true),
  ev(0, 'SessionStatus', { Status: 'Inactive' }, true),
  ev(0, 'RaceControlMessages', { Messages: [] }, true),
  ev(0, 'TimingData', { Lines: { '63': { Line: 1 }, '43': { Line: 2 }, '41': { Line: 3 } } }, true),
]);

const step = (state: F1State, ...events: FeedEvent[]) => {
  const next = applyEvents(state, events);
  return { next, alerts: detectAlerts(state, next) };
};

describe('detectAlerts', () => {
  it('reports start, safety car, green and the chequered flag', () => {
    let s = base;
    let r = step(s, ev(10, 'SessionStatus', { Status: 'Started' }));
    expect(r.alerts.map((a) => a.kind)).toEqual(['start']);
    expect(r.alerts[0]!.data.session).toBe('Race');
    s = r.next;
    r = step(s, ev(20, 'TrackStatus', { Status: '4', Message: 'SCDeployed' }));
    expect(r.alerts).toMatchObject([{ kind: 'sc', cars: [], tag: 'track-11396' }]);
    s = r.next;
    r = step(s, ev(30, 'TrackStatus', { Status: '1', Message: 'AllClear' }));
    expect(r.alerts.map((a) => a.kind)).toEqual(['green']);
    // A yellow flag clearing is not news.
    s = applyEvents(r.next, [ev(35, 'TrackStatus', { Status: '2', Message: 'Yellow' })]);
    r = step(s, ev(36, 'TrackStatus', { Status: '1', Message: 'AllClear' }));
    expect(r.alerts).toEqual([]);
    r = step(
      r.next,
      ev(40, 'TrackStatus', { Status: '5', Message: 'Red' }),
      ev(41, 'SessionStatus', { Status: 'Finished' }),
    );
    expect(r.alerts.map((a) => a.kind)).toEqual(['red', 'chequered']);
  });

  it('says who is in the top three at the flag', () => {
    const s = applyEvents(base, [
      ev(10, 'SessionStatus', { Status: 'Started' }),
      ev(20, 'TimingData', {
        Lines: { '63': { Position: '2' }, '43': { Position: '1' }, '41': { Position: '3' } },
      }),
    ]);
    const r = step(s, ev(30, 'SessionStatus', { Status: 'Finished' }));
    expect(r.alerts[0]).toMatchObject({
      kind: 'chequered',
      data: { session: 'Race', top: '1 COL, 2 RUS, 3 LIN' },
    });
  });

  it('reports rain starting, not rain already falling when first heard of', () => {
    const wet = step(base, ev(10, 'WeatherData', { Rainfall: '1' }));
    expect(wet.alerts).toEqual([]);
    const dry = applyEvents(base, [ev(10, 'WeatherData', { Rainfall: '0' })]);
    const r = step(dry, ev(20, 'WeatherData', { Rainfall: '1' }));
    expect(r.alerts).toMatchObject([{ kind: 'rain', cars: [], tag: 'weather-11396' }]);
  });

  it('reports new penalties and investigations with the cars involved', () => {
    const { alerts } = step(
      base,
      ev(10, 'RaceControlMessages', {
        Messages: {
          '0': {
            Message:
              'FIA STEWARDS: TURN 1 INCIDENT INVOLVING CARS 43 (COL) AND 41 (LIN) UNDER INVESTIGATION - CAUSING A COLLISION',
          },
          '1': {
            Message:
              'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE',
          },
          '2': {
            Message:
              'FIA STEWARDS: PENALTY SERVED - 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK',
          },
          '3': { Message: 'CAR 63 (RUS) TIME 1:41.346 DELETED - TRACK LIMITS AT TURN 12' },
        },
      }),
    );
    expect(alerts).toMatchObject([
      { kind: 'investigation', cars: ['43', '41'], data: { cars: 'COL, LIN' } },
      { kind: 'penalty', cars: ['63'], data: { tla: 'RUS', penalty: '5 s' } },
    ]);
    // Seen messages don't repeat.
    const again = step(
      applyEvents(base, [ev(10, 'RaceControlMessages', { Messages: { '0': { Message: 'X' } } })]),
      ev(20, 'WeatherData', {}),
    );
    expect(again.alerts).toEqual([]);
  });

  it('reports pit stops and retirements', () => {
    const started = applyEvents(base, [ev(5, 'SessionStatus', { Status: 'Started' })]);
    const { alerts } = step(
      started,
      ev(10, 'TimingData', { Lines: { '63': { InPit: true }, '43': { Retired: true } } }),
    );
    expect(alerts.map((a) => [a.kind, a.cars[0]])).toEqual([
      ['pit', '63'],
      ['retired', '43'],
    ]);
  });
});
