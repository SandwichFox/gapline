import { describe, expect, it } from 'vitest';
import { newRaceControlMessages } from './rc-notifications';
import { useSession, type SessionState } from './store';

function state(messages: Record<string, { Message: string }>, epoch = 1): SessionState {
  const base = useSession.getState();
  return {
    ...base,
    epoch,
    state: { ...base.state, topics: { RaceControlMessages: { Messages: Object.values(messages) } } },
  };
}

describe('race control announcements', () => {
  it.each(['live', 'replay'] as const)(
    'announces new messages including the first in %s playback',
    (mode) => {
      const empty = { ...state({}), mode };
      const first = { ...state({ 0: { Message: 'GREEN LIGHT' } }), mode };
      expect(newRaceControlMessages(first, empty).map((m) => m.Message)).toEqual(['GREEN LIGHT']);
      const next = {
        ...state({
          0: { Message: 'GREEN LIGHT' },
          1: { Message: 'YELLOW FLAG' },
          2: { Message: 'SAFETY CAR DEPLOYED' },
        }),
        mode,
      };
      expect(newRaceControlMessages(next, first).map((m) => m.id)).toEqual([2, 1]);
      expect(newRaceControlMessages(next, next)).toEqual([]);
    },
  );

  it('does not announce snapshots on load, reconnect, seek or delay changes', () => {
    const before = state({ 0: { Message: 'GREEN LIGHT' } });
    const snapshot = state({ 0: { Message: 'GREEN LIGHT' }, 1: { Message: 'YELLOW FLAG' } }, 2);
    expect(newRaceControlMessages(snapshot, before)).toEqual([]);
    const next = state(
      { 0: { Message: 'GREEN LIGHT' }, 1: { Message: 'YELLOW FLAG' }, 2: { Message: 'CLEAR' } },
      2,
    );
    expect(newRaceControlMessages(next, snapshot).map((m) => m.id)).toEqual([2]);
    expect(newRaceControlMessages(before, snapshot)).toEqual([]);
  });

  it('does not reannounce corrections to existing messages', () => {
    expect(
      newRaceControlMessages(state({ 0: { Message: 'CORRECTED' } }), state({ 0: { Message: 'ORIGINAL' } })),
    ).toEqual([]);
  });
});
