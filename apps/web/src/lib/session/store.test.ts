import { describe, expect, it } from 'vitest';
import { selectSessionEnded, useSession, type SessionState } from './store';

function withTopics(topics: Record<string, unknown>): SessionState {
  const s = useSession.getState();
  return { ...s, state: { ...s.state, topics: topics as SessionState['state']['topics'] } };
}

describe('selectSessionEnded', () => {
  it('is false while a session runs or between its parts', () => {
    expect(selectSessionEnded(withTopics({}))).toBe(false);
    expect(selectSessionEnded(withTopics({ SessionStatus: { Status: 'Started' } }))).toBe(false);
    expect(selectSessionEnded(withTopics({ SessionStatus: { Status: 'Finished' } }))).toBe(false);
  });

  it('is true once F1 closes or archives the session', () => {
    expect(selectSessionEnded(withTopics({ SessionStatus: { Status: 'Finalised' } }))).toBe(true);
    expect(selectSessionEnded(withTopics({ SessionStatus: { Status: 'Ends' } }))).toBe(true);
    expect(selectSessionEnded(withTopics({ SessionInfo: { ArchiveStatus: { Status: 'Complete' } } }))).toBe(
      true,
    );
  });
});
