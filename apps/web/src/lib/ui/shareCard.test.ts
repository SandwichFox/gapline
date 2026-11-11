import { describe, expect, it } from 'vitest';
import { cardSlug, duelShare, splitName } from './shareCard';

describe('share card helpers', () => {
  it('splits first names from the family name', () => {
    expect(splitName('Lando Norris')).toEqual(['Lando', 'Norris']);
    expect(splitName('Andrea Kimi Antonelli')).toEqual(['Andrea Kimi', 'Antonelli']);
    expect(splitName('  Mira   KOVAC ')).toEqual(['Mira', 'KOVAC']);
    expect(splitName('Ferrari')).toEqual(['', 'Ferrari']);
  });

  it('gives the better side the longer bar, also where lower is better', () => {
    expect(duelShare(3, 1)).toEqual([0.75, 0.25]);
    expect(duelShare(2, 6, true)).toEqual([0.75, 0.25]);
    expect(duelShare(0, 0)).toEqual([0, 0]);
    expect(duelShare(undefined, 4)).toBeUndefined();
  });

  it('makes file-name slugs', () => {
    expect(cardSlug('São Paulo Grand Prix')).toBe('sao-paulo-grand-prix');
  });
});
