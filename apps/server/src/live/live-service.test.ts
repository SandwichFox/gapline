import type { LiveStatus } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { Timeline } from '../timeline/timeline';
import { currentSessionKey, onAir } from './live-service';

describe('onAir', () => {
  const connected: LiveStatus = { connected: true, authenticated: false, topics: [] };
  const session = (archive?: string) => {
    const tl = new Timeline();
    tl.meta = { id: '9999', year: 2026, meetingName: 'Test GP', sessionName: 'Race', kind: 'race' };
    tl.append({ t: 1, topic: 'SessionInfo', data: { Key: 9999, ArchiveStatus: { Status: archive } } });
    return tl;
  };

  it('is on while the session is running, until F1 archives it', () => {
    expect(onAir({ timeline: session('Generating'), status: connected })).toBe(true);
    expect(onAir({ timeline: session('Complete'), status: connected })).toBe(false);
  });

  it('is off without a session or a connection', () => {
    expect(onAir(undefined)).toBe(false);
    expect(onAir({ timeline: undefined, status: connected })).toBe(false);
    expect(onAir({ timeline: new Timeline(), status: connected })).toBe(false);
    expect(onAir({ timeline: session('Generating'), status: { ...connected, connected: false } })).toBe(
      false,
    );
  });
});

describe('currentSessionKey', () => {
  const answer = (status: number, body: string) => () => Promise.resolve(new Response(body, { status }));

  it("reads the session F1's live timing is on, past the byte order mark", async () => {
    const body = '\uFEFF{"Key":11404,"Type":"Race","Name":"Race"}';
    expect(await currentSessionKey(answer(200, body))).toBe(11404);
  });

  it('knows nothing when F1 does not answer', async () => {
    expect(await currentSessionKey(answer(403, '<Error/>'))).toBeUndefined();
  });
});
