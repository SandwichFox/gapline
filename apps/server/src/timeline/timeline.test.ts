import { applyEvents, createState, type FeedEvent } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { PlaybackCursor } from './cursor';
import { Timeline } from './timeline';

const T0 = Date.UTC(2026, 9, 25, 20);

/** A synthetic 10-minute session: a lap counter tick every 10 s and a car sample every second. */
function session(): FeedEvent[] {
  const events: FeedEvent[] = [
    { t: T0, topic: 'SessionInfo', data: { Key: 1, Name: 'Race', Type: 'Race' }, full: true },
    { t: T0, topic: 'SessionStatus', data: { Status: 'Inactive' }, full: true },
    { t: T0 + 30_000, topic: 'SessionStatus', data: { Status: 'Started' } },
  ];
  for (let i = 1; i <= 60; i++) {
    events.push({ t: T0 + i * 10_000, topic: 'LapCount', data: { CurrentLap: i, TotalLaps: 60 } });
    events.push({
      t: T0 + i * 10_000,
      topic: 'TimingData',
      data: { Lines: { '1': { NumberOfLaps: i, Position: '1' } } },
    });
  }
  for (let s = 0; s < 600; s++) {
    events.push({
      t: T0 + s * 1000 + 500,
      topic: 'TelemetryCar',
      data: { '1': [[T0 + s * 1000, 10000, 300, 8, 100, 0, 0]] },
    });
  }
  return events.sort((a, b) => a.t - b.t);
}

describe('Timeline', () => {
  const events = session();
  const tl = new Timeline(60_000);
  tl.appendAll(events);

  it('separates telemetry from topic events', () => {
    expect(tl.events.every((e) => e.topic !== 'TelemetryCar')).toBe(true);
    expect(tl.car.get('1')).toHaveLength(600);
    expect(tl.start).toBe(T0);
  });

  it('stateAt via keyframes equals replaying from the start', () => {
    for (const t of [T0, T0 + 61_000, T0 + 299_999, T0 + 300_000, T0 + 599_000, T0 + 10_000_000]) {
      const expected = applyEvents(
        createState(),
        events.filter((e) => e.t <= t && !e.topic.startsWith('Telemetry')),
      );
      expect(tl.stateAt(t)).toEqual(expected);
    }
  });

  it('clamps out-of-order event times', () => {
    const t = new Timeline();
    t.append({ t: 10, topic: 'TrackStatus', data: { Status: '1' } });
    t.append({ t: 5, topic: 'TrackStatus', data: { Status: '2' } });
    expect(t.events.map((e) => e.t)).toEqual([10, 10]);
  });
});

describe('PlaybackCursor', () => {
  const tl = new Timeline();
  tl.appendAll(session());

  it('replays events and telemetry at speed and stops at the end', () => {
    let wall = 0;
    const sent: { type: string; [k: string]: unknown }[] = [];
    const c = new PlaybackCursor({ mode: 'replay', send: (m) => sent.push(m), wallNow: () => wall });
    c.speed = 10;
    c.attach(tl, tl.meta);
    expect(sent.map((m) => m.type)).toEqual(['hello', 'snapshot', 'clock']);
    // Default start: 15 s before the session went live.
    expect(c.pos).toBe(T0 + 15_000);
    sent.length = 0;
    wall += 1000; // 10 s of session time
    c.tick();
    const events = sent.filter((m) => m.type === 'events').flatMap((m) => m.events as FeedEvent[]);
    expect(events.map((e) => e.topic)).toEqual(
      ['LapCount', 'TimingData', 'LapCount', 'TimingData', 'SessionStatus'].slice(0, events.length),
    );
    expect(events.every((e) => e.t > T0 + 15_000 && e.t <= T0 + 25_000)).toBe(true);
    const telemetry = sent.find((m) => m.type === 'telemetry') as
      { car: Record<string, unknown[]> } | undefined;
    expect(telemetry?.car['1']).toHaveLength(10);
    wall += 1_000_000;
    c.tick();
    expect(c.pos).toBe(tl.end);
    expect(c.playing).toBe(false);
  });

  it('follows the live edge minus the delay', () => {
    let now = T0 + 300_000;
    const sent: { type: string; [k: string]: unknown }[] = [];
    const c = new PlaybackCursor({
      mode: 'live',
      send: (m) => sent.push(m),
      liveNow: () => now,
      wallNow: () => 0,
    });
    c.delayMs = 60_000;
    c.attach(tl, tl.meta);
    expect(c.pos).toBe(T0 + 240_000);
    now += 5_000;
    c.tick();
    expect(c.pos).toBe(T0 + 245_000);
    c.setDelay(0);
    expect(c.delayMs).toBe(0);
  });

  it('tells a live client when car positions begin', () => {
    const live = new Timeline();
    for (const ev of session().slice(0, 3)) live.append(ev);
    const sent: { type: string; [k: string]: unknown }[] = [];
    const c = new PlaybackCursor({ mode: 'live', send: (m) => sent.push(m), liveNow: () => T0 + 60_000 });
    c.attach(live, live.meta);
    expect(sent[0]).toMatchObject({ type: 'hello', capabilities: { positions: false } });
    c.tick();
    expect(sent.filter((m) => m.type === 'capabilities')).toEqual([]);
    live.append({ t: T0 + 60_000, topic: 'TelemetryPos', data: { '1': [[T0 + 60_000, 1, 2, 0]] } });
    c.tick();
    c.tick();
    expect(sent.filter((m) => m.type === 'capabilities')).toEqual([
      { type: 'capabilities', capabilities: expect.objectContaining({ positions: true }) },
    ]);
  });
});
