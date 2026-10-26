import { describe, expect, it } from 'vitest';
import { appearanceVars, backdropColors, DEFAULT_APPEARANCE, rowHeight, type Appearance } from './appearance';

const look = (patch: Partial<Appearance> = {}): Appearance => ({ ...DEFAULT_APPEARANCE, ...patch });

describe('appearance', () => {
  it("keeps the classic design's corners, spacing and colours", () => {
    const vars = appearanceVars(look({ design: 'classic' }));
    expect(vars['--panel-radius']).toBe('8px');
    expect(appearanceVars(look())['--panel-radius']).toBe('24px');
    expect(vars['--spacing']).toBe('0.25rem');
    expect(vars['--accent']).toBe('#e10600');
    expect(rowHeight(look({ design: 'classic' }))).toBe(34);
  });

  it('turns glass strength into blur and transparency, and reduced transparency into solid panels', () => {
    expect(appearanceVars(look())).toMatchObject({ '--glass-blur': '17px', '--glass-alpha': '0.48' });
    expect(appearanceVars(look({ glass: 0 }))).toMatchObject({
      '--glass-blur': '6px',
      '--glass-alpha': '0.72',
    });
    expect(appearanceVars(look({ glass: 100 }))).toMatchObject({
      '--glass-blur': '24px',
      '--glass-alpha': '0.32',
    });
    expect(appearanceVars(look({ reduceTransparency: true }))).toMatchObject({
      '--glass-blur': '0px',
      '--glass-alpha': '0.94',
    });
  });

  it('scales spacing and grid rows with density and text size, within bounds', () => {
    expect(appearanceVars(look({ density: 'compact' }))['--spacing']).toBe('0.21875rem');
    expect(rowHeight(look({ textScale: 120, density: 'comfortable' }))).toBe(43);
    expect(rowHeight(look({ textScale: 400 }))).toBe(rowHeight(look({ textScale: 125 })));
    expect(appearanceVars(look({ radius: 99 }))['--panel-radius']).toBe('28px');
    expect(appearanceVars(look({ radius: 0 }))['--panel-radius']).toBe('0px');
  });

  it("colours the backdrop by the favourites' teams, else by the accent", () => {
    expect(backdropColors(look({ backdrop: 'team' }), ['#FF8000', '#ff8000', '#3671C6'])).toEqual([
      '#ff8000',
      '#3671c6',
      '#3b2a8f',
    ]);
    expect(backdropColors(look({ backdrop: 'team', accent: '#27f4d2' }), [])[0]).toBe('#27f4d2');
    expect(backdropColors(look({ backdrop: 'aurora', accent: 'not a colour' }), ['#ff8000'])[0]).toBe(
      '#e10600',
    );
  });
});
