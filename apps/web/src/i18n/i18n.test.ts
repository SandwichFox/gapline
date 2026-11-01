import { describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import it_ from './it.json';
import { pickLanguage } from './languages';
import pt from './pt.json';

function keys(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

const flat = (o: unknown) =>
  Object.fromEntries(
    keys(o).map((k) => [k, k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown>)[p], o)]),
  ) as Record<string, string>;
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

const OTHERS = { de, es, fr, it: it_, pt };

describe.each(Object.entries(OTHERS))('translations: %s', (_, other) => {
  it('has every English key and no extras', () => {
    const e = new Set(keys(en));
    const o = new Set(keys(other));
    expect([...e].filter((k) => !o.has(k))).toEqual([]);
    expect([...o].filter((k) => !e.has(k))).toEqual([]);
  });

  it('keeps interpolation placeholders', () => {
    const fe = flat(en);
    const fo = flat(other);
    const mismatched = Object.keys(fe).filter(
      (k) => JSON.stringify(vars(fe[k]!)) !== JSON.stringify(vars(fo[k] ?? '')),
    );
    expect(mismatched).toEqual([]);
  });

  it('has no empty strings', () => {
    expect(Object.entries(flat(other)).filter(([, v]) => !String(v).trim())).toEqual([]);
  });
});

describe('pickLanguage', () => {
  it('takes the first of the browser’s languages the app has', () => {
    expect(pickLanguage(['pt-BR', 'en-US'])).toBe('pt');
    expect(pickLanguage(['nl-NL', 'fr-CA', 'de'])).toBe('fr');
    expect(pickLanguage(['en-GB', 'de-DE'])).toBe('en');
    expect(pickLanguage(['ja-JP'])).toBe('en');
    expect(pickLanguage([])).toBe('en');
  });
});
