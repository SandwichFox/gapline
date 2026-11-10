import { describe, expect, it } from 'vitest';
import { migrateStorage } from './storage-migration';

function store(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('migrateStorage', () => {
  it('moves the F1 Dash keys to the Gapline keys', () => {
    const s = store({ 'f1dash.settings': '{"state":{"theme":"light"}}', 'f1dash.layout': 'L', other: 'x' });
    migrateStorage(s);
    expect(Object.fromEntries(s.map)).toEqual({
      'gapline.settings': '{"state":{"theme":"light"}}',
      'gapline.layout': 'L',
      other: 'x',
    });
  });

  it('keeps what is already stored under the new key', () => {
    const s = store({ 'f1dash.admin': 'old', 'gapline.admin': 'new' });
    migrateStorage(s);
    expect(Object.fromEntries(s.map)).toEqual({ 'gapline.admin': 'new' });
  });

  it('does nothing a second time', () => {
    const s = store({ 'gapline.settings': 'S' });
    migrateStorage(s);
    expect(Object.fromEntries(s.map)).toEqual({ 'gapline.settings': 'S' });
  });
});
