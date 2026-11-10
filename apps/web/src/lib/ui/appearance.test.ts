import { describe, expect, it } from 'vitest';
import { appearanceVars, DEFAULT_APPEARANCE, rowHeight, type Appearance } from './appearance';

const look = (patch: Partial<Appearance> = {}): Appearance => ({ ...DEFAULT_APPEARANCE, ...patch });

describe('appearance', () => {
  it("has formula1.com's corners and red by default", () => {
    const vars = appearanceVars(look());
    expect(vars['--panel-radius']).toBe('8px');
    expect(vars['--spacing']).toBe('0.25rem');
    expect(vars['--accent']).toBe('#e10600');
    expect(rowHeight(look())).toBe(34);
    expect(appearanceVars(look({ accent: 'not a colour' }))['--accent']).toBe('#e10600');
  });

  it('scales spacing and grid rows with density and text size, within bounds', () => {
    expect(appearanceVars(look({ density: 'compact' }))['--spacing']).toBe('0.21875rem');
    expect(rowHeight(look({ textScale: 120, density: 'comfortable' }))).toBe(43);
    expect(rowHeight(look({ textScale: 400 }))).toBe(rowHeight(look({ textScale: 125 })));
    expect(appearanceVars(look({ radius: 99 }))['--panel-radius']).toBe('28px');
    expect(appearanceVars(look({ radius: 0 }))['--panel-radius']).toBe('0px');
  });
});
