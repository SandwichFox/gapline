import { applyEvents, createState, selectDriverRows, selectRaceControl, type FeedEvent } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { openf1Events, TrackStatusMachine, type OpenF1Bundle } from './openf1';

describe('TrackStatusMachine', () => {
  it('follows safety car, VSC, red flags and sector yellows', () => {
    const m = new TrackStatusMachine();
    const seq = [
      { message: 'YELLOW IN TRACK SECTOR 4', flag: 'YELLOW', scope: 'Sector', sector: 4 },
      { message: 'CLEAR IN TRACK SECTOR 4', flag: 'CLEAR', scope: 'Sector', sector: 4 },
      { category: 'SafetyCar', message: 'SAFETY CAR DEPLOYED' },
      { category: 'SafetyCar', message: 'SAFETY CAR IN THIS LAP' },
      { message: 'TRACK CLEAR', flag: 'CLEAR', scope: 'Track' },
      { category: 'SafetyCar', message: 'VIRTUAL SAFETY CAR DEPLOYED' },
      { category: 'SafetyCar', message: 'VIRTUAL SAFETY CAR ENDING' },
      { message: 'GREEN', flag: 'GREEN', scope: 'Track' },
      { message: 'RED FLAG', flag: 'RED', scope: 'Track' },
    ].map((x) => m.apply({ date: '', ...x }, 0)?.Status);
    expect(seq).toEqual(['2', '1', '4', undefined, '1', '6', '7', '1', '5']);
  });

  it('understands the short VSC wording and ends a VSC without a message', () => {
    const m = new TrackStatusMachine();
    expect(m.apply({ date: '', category: 'SafetyCar', message: 'VSC DEPLOYED' }, 0)?.Status).toBe('6');
    expect(m.apply({ date: '', category: 'SafetyCar', message: 'VSC ENDING' }, 1000)?.Status).toBe('7');
    expect(m.pendingUntil()).toBe(16_000);
    expect(m.tick(10_000)).toBeUndefined();
    expect(m.tick(16_000)?.Status).toBe('1');
    // A message after the ending window must not revive the VSC.
    expect(m.apply({ date: '', message: 'CAR 1 TIME DELETED' }, 30_000)).toBeUndefined();
  });
});

describe('openf1Events', () => {
  const start = '2026-10-25T20:00:00+00:00';
  const bundle: OpenF1Bundle = {
    session: {
      session_key: 11396,
      meeting_key: 1297,
      session_name: 'Race',
      session_type: 'Race',
      date_start: start,
      date_end: '2026-10-25T22:00:00+00:00',
      gmt_offset: '-05:00:00',
      circuit_key: 9,
      circuit_short_name: 'Austin',
      country_name: 'United States',
      location: 'Austin',
      year: 2026,
    },
    meeting: { meeting_key: 1297, meeting_name: 'United States Grand Prix', date_start: start, year: 2026 },
    drivers: [
      { driver_number: 12, name_acronym: 'ANT', team_colour: '27F4D2', team_name: 'Mercedes' },
      { driver_number: 1, name_acronym: 'NOR', team_colour: 'FF8000', team_name: 'McLaren' },
    ],
    positions: [
      // Recorded long before the session start.
      { date: '2026-10-25T19:05:00+00:00', driver_number: 12, position: 1 },
      { date: '2026-10-25T19:05:00+00:00', driver_number: 1, position: 2 },
    ],
    laps: [
      {
        driver_number: 12,
        lap_number: 1,
        date_start: null,
        lap_duration: 100,
        duration_sector_1: 30,
        duration_sector_2: 40,
        duration_sector_3: 30,
        segments_sector_1: [2049, 2051],
      },
      {
        driver_number: 12,
        lap_number: 2,
        date_start: '2026-10-25T20:01:40+00:00',
        lap_duration: 95,
        duration_sector_1: 28,
        duration_sector_2: 38,
        duration_sector_3: 29,
      },
      {
        driver_number: 1,
        lap_number: 1,
        date_start: null,
        lap_duration: 101,
        duration_sector_1: 31,
        duration_sector_2: 40,
        duration_sector_3: 30,
      },
      {
        driver_number: 1,
        lap_number: 2,
        date_start: '2026-10-25T20:01:41+00:00',
        lap_duration: 96,
        duration_sector_1: 29,
        duration_sector_2: 38,
        duration_sector_3: 29,
      },
    ],
    intervals: [{ date: '2026-10-25T20:01:41+00:00', driver_number: 1, gap_to_leader: 1.0, interval: 1.0 }],
    raceControl: [
      {
        date: '2026-10-25T20:02:00+00:00',
        category: 'SafetyCar',
        message: 'SAFETY CAR DEPLOYED',
        lap_number: 2,
      },
    ],
    stints: [
      {
        driver_number: 12,
        stint_number: 1,
        lap_start: 1,
        lap_end: 2,
        compound: 'MEDIUM',
        tyre_age_at_start: 0,
      },
    ],
    pits: [],
    weather: [
      {
        date: '2026-10-25T20:00:30+00:00',
        air_temperature: 27,
        track_temperature: 35.6,
        humidity: 41,
        pressure: 1004,
        rainfall: 0,
        wind_direction: 116,
        wind_speed: 2.4,
      },
    ],
    radio: [
      {
        date: '2026-10-25T20:01:00+00:00',
        driver_number: 12,
        recording_url:
          'https://livetiming.formula1.com/static/2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/TeamRadio/ANT_12_x.mp3',
      },
    ],
    results: [
      { position: 1, driver_number: 12, number_of_laps: 2 },
      { position: null, driver_number: 1, number_of_laps: 2, dnf: true },
    ],
    car: {
      '12': [
        // A stray sample from the previous day, as OpenF1 sometimes returns.
        [Date.parse(start) - 22 * 3600_000, 9000, 0, 0, 0, 0, 0],
        [Date.parse(start) + 1000, 11000, 300, 8, 100, 0, 12],
      ],
    },
    location: { '12': [[Date.parse(start) + 1000, 100, 200, 0]] },
  };
  const { meta, events } = openf1Events(bundle);
  const state = applyEvents(
    createState(),
    events.filter((e: FeedEvent) => !e.topic.startsWith('Telemetry')),
  );

  it('derives meta and the archive path from team radio urls', () => {
    expect(meta).toMatchObject({
      id: '11396',
      kind: 'race',
      meetingName: 'United States Grand Prix',
      path: '2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/',
    });
    expect(state.topics.TeamRadio?.Captures).toEqual({
      '0': { Utc: '2026-10-25T20:01:00+00:00', RacingNumber: '12', Path: 'TeamRadio/ANT_12_x.mp3' },
    });
  });

  it('rebuilds timing in feed format', () => {
    const rows = selectDriverRows(state);
    expect(rows.map((r) => r.tla)).toEqual(['ANT', 'NOR']);
    expect(rows[0]!.lastLap).toEqual({ value: '1:35.000', color: 'purple' });
    expect(rows[0]!.laps).toBe(2);
    expect(rows[0]!.tyre).toMatchObject({ compound: 'MEDIUM', age: 2 });
    expect(rows[1]!.interval).toBe('+1.000');
    expect(state.topics.TrackStatus?.Status).toBe('4');
    expect(selectRaceControl(state)[0]?.Message).toBe('SAFETY CAR DEPLOYED');
    expect(state.derived.laps['12']!.map((l) => l.time)).toEqual([100000, 95000]);
  });

  it('drops cars that did not finish to the bottom', () => {
    const nor = selectDriverRows(state).find((r) => r.tla === 'NOR')!;
    expect(nor).toMatchObject({ retired: true, showPosition: false });
  });

  it('starts the race one lap-1 time before lap 2', () => {
    const started = state.derived.sessionStatusLog.find((s) => s.status === 'Started');
    expect(started?.t).toBe(Date.parse('2026-10-25T20:01:40Z') - 100_000);
  });

  it('includes telemetry within the session window only', () => {
    const car = events.filter((e) => e.topic === 'TelemetryCar');
    expect(car).toHaveLength(1);
    expect(car[0]!.t).toBeGreaterThan(Date.parse(start));
    expect(events.some((e) => e.topic === 'TelemetryPos')).toBe(true);
  });

  it('puts the full initial state before everything else', () => {
    const firstDelta = events.findIndex((e) => !e.full);
    expect(events.slice(0, firstDelta).map((e) => e.topic)).toContain('SessionInfo');
    expect(events.slice(firstDelta).some((e) => e.full)).toBe(false);
  });
});
