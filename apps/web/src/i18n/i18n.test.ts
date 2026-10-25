import { describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';

function keys(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('translations', () => {
  it('German has every English key and no extras', () => {
    const e = new Set(keys(en));
    const d = new Set(keys(de));
    expect([...e].filter((k) => !d.has(k))).toEqual([]);
    expect([...d].filter((k) => !e.has(k))).toEqual([]);
  });

  it('keeps interpolation placeholders', () => {
    const flat = (o: unknown) =>
      Object.fromEntries(
        keys(o).map((k) => [k, k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown>)[p], o)]),
      );
    const fe = flat(en) as Record<string, string>;
    const fd = flat(de) as Record<string, string>;
    const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    const mismatched = Object.keys(fe).filter(
      (k) => JSON.stringify(vars(fe[k]!)) !== JSON.stringify(vars(fd[k] ?? '')),
    );
    expect(mismatched).toEqual([]);
  });
});
