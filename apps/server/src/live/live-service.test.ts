import type { LiveStatus } from '@f1dash/core';
import { describe, expect, it } from 'vitest';
import { Timeline } from '../timeline/timeline';
import { onAir } from './live-service';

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
