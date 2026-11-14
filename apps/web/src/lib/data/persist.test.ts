import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { MAX_AGE_MS, restore, serialise } from './persist';

const NOW = Date.parse('2026-11-14T12:00:00Z');

function client() {
  const c = new QueryClient();
  c.setQueryData(['season', 2026], { year: 2026 }, { updatedAt: NOW - 1000 });
  c.setQueryData(['schedule', 2026], { rounds: [] }, { updatedAt: NOW - 2000 });
  c.setQueryData(['status'], { onAir: true }, { updatedAt: NOW });
  c.setQueryData(['weather', 'live'], { hours: [] }, { updatedAt: NOW });
  return c;
}

describe('kept queries', () => {
  it('keeps season data, never the status or the live weather', () => {
    const next = new QueryClient();
    restore(next, serialise(client(), 'b1', NOW), 'b1', NOW);
    expect(next.getQueryData(['season', 2026])).toEqual({ year: 2026 });
    expect(next.getQueryData(['schedule', 2026])).toEqual({ rounds: [] });
    expect(next.getQueryData(['status'])).toBeUndefined();
    expect(next.getQueryData(['weather', 'live'])).toBeUndefined();
    // With its age, so the page fetches it again behind what it shows.
    expect(next.getQueryState(['season', 2026])?.dataUpdatedAt).toBe(NOW - 1000);
  });

  it('drops another build’s data and data older than three days', () => {
    const raw = serialise(client(), 'b1', NOW);
    const other = new QueryClient();
    restore(other, raw, 'b2', NOW);
    expect(other.getQueryData(['season', 2026])).toBeUndefined();
    const later = new QueryClient();
    restore(later, raw, 'b1', NOW + MAX_AGE_MS);
    expect(later.getQueryData(['season', 2026])).toBeUndefined();
  });

  it('passes over nothing stored and anything unreadable', () => {
    const c = new QueryClient();
    restore(c, null, 'b1', NOW);
    restore(c, '{not json', 'b1', NOW);
    restore(c, '{"build":"b1"}', 'b1', NOW);
    expect(c.getQueryCache().getAll()).toHaveLength(0);
  });
});
