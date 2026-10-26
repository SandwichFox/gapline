import { describe, expect, it } from 'vitest';
import { parseRecords, SseRecordReader } from './signalr';

describe('SignalR framing', () => {
  it('splits 0x1e-terminated records and keeps the rest', () => {
    const { records, rest } = parseRecords('{}\x1e{"type":6}\x1e{"type":1,"tar');
    expect(records).toEqual([{}, { type: 6 }]);
    expect(rest).toBe('{"type":1,"tar');
  });

  it('reads records from SSE data lines split across chunks', () => {
    const reader = new SseRecordReader();
    expect(reader.push('data: {}\x1e\n\ndata: {"type":1,"target":"feed",')).toEqual([{}]);
    expect(reader.push('"arguments":["TrackStatus",{"Status":"4"},"2026-10-25T20:00:00Z"]}\x1e\r\n')).toEqual(
      [{ type: 1, target: 'feed', arguments: ['TrackStatus', { Status: '4' }, '2026-10-25T20:00:00Z'] }],
    );
  });

  it('joins a record spread over several data lines', () => {
    const reader = new SseRecordReader();
    expect(reader.push('data: {"type":3,\ndata: "invocationId":"0"}\x1e\n')).toEqual([
      { type: 3, invocationId: '0' },
    ]);
  });
});
