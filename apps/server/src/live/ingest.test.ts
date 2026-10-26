import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeZ, feedToEvents, subscribeResultToEvents } from './ingest';

const z = (obj: unknown) => deflateRawSync(Buffer.from(JSON.stringify(obj))).toString('base64');

describe('ingest', () => {
  it('decodes compressed car data into compact samples', () => {
    const raw = {
      Entries: [
        {
          Utc: '2026-10-25T20:00:00.1234567Z',
          Cars: { '1': { Channels: { '0': 11000, '2': 310, '3': 8, '4': 100, '5': 0, '45': 12 } } },
        },
      ],
    };
    expect(decodeZ(z(raw))).toEqual(raw);
    const [ev] = feedToEvents('CarData.z', z(raw), 5);
    expect(ev).toEqual({
      t: 5,
      topic: 'TelemetryCar',
      data: { '1': [[Date.UTC(2026, 9, 25, 20, 0, 0, 123), 11000, 310, 8, 100, 0, 12]] },
    });
  });

  it('decodes positions', () => {
    const raw = {
      Position: [
        { Timestamp: '2026-10-25T20:00:00Z', Entries: { '44': { Status: 'OnTrack', X: 10, Y: -20, Z: 3 } } },
      ],
    };
    expect(feedToEvents('Position.z', z(raw), 1)[0]!.data).toEqual({
      '44': [[Date.UTC(2026, 9, 25, 20), 10, -20, 3]],
    });
  });

  it('ignores unknown topics and marks subscribe results as full state', () => {
    expect(feedToEvents('SomethingNew', {}, 1)).toEqual([]);
    const events = subscribeResultToEvents(
      { TrackStatus: { Status: '1' }, Heartbeat: { Utc: '2026-10-25T20:00:00Z' }, SessionInfo: { Key: 1 } },
      0,
    );
    expect(events.map((e) => e.topic)).toEqual(['SessionInfo', 'TrackStatus', 'Heartbeat']);
    expect(events.every((e) => e.full && e.t === Date.UTC(2026, 9, 25, 20))).toBe(true);
  });
});
