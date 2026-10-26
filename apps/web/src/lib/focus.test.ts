import { describe, expect, it } from 'vitest';
import { dashedAmong, similarColor } from './focus';

describe('similarColor', () => {
  it('pairs liveries that look alike on a chart', () => {
    // 2026: Ferrari and Audi, Haas and Cadillac.
    expect(similarColor('#ED1131', '#F50537')).toBe(true);
    expect(similarColor('#9C9FA2', '#909090')).toBe(true);
    expect(similarColor('#ED1131', '#ED1131')).toBe(true);
    // Mercedes and McLaren, Ferrari and Aston Martin are clearly apart.
    expect(similarColor('#00D7B6', '#F47600')).toBe(false);
    expect(similarColor('#ED1131', '#229971')).toBe(false);
    expect(similarColor('var(--ink-1)', 'var(--ink-1)')).toBe(true);
  });

  it('dashes the later of each look-alike pair', () => {
    expect([
      ...dashedAmong([
        { id: 'LEC', color: '#ED1131' },
        { id: 'NOR', color: '#F47600' },
        { id: 'BOR', color: '#F50537' },
      ]),
    ]).toEqual(['BOR']);
  });
});
