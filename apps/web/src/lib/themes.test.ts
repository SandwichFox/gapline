import { describe, expect, it } from 'vitest';
import { appearanceVars, backdropColors, DEFAULT_APPEARANCE } from './appearance';
import { applyTheme, baseTheme, PALETTE_IDS, PALETTES } from './themes';

describe('themes', () => {
  it('sit on dark or light, and on the page as data-theme and data-palette', () => {
    expect(baseTheme('system')).toBeUndefined();
    expect(baseTheme('light')).toBe('light');
    expect(baseTheme('midnight')).toBe('dark');
    expect(baseTheme('paddock')).toBe('light');
    // The page root, as far as applyTheme touches it (the tests run without a DOM).
    const attrs = new Map<string, string>();
    const dataset: Record<string, string> = {};
    const root = {
      dataset,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      removeAttribute: (k: string) => attrs.delete(k),
    } as unknown as HTMLElement;
    applyTheme(root, 'paddock');
    expect([attrs.get('data-theme'), dataset.palette]).toEqual(['light', 'paddock']);
    applyTheme(root, 'system');
    expect([attrs.has('data-theme'), 'palette' in dataset]).toEqual([false, false]);
  });

  it('bring their own background colours, the accent where they say so; team colours still win', () => {
    const look = { ...DEFAULT_APPEARANCE, accent: '#ff8000' };
    expect(backdropColors({ ...look, palette: 'midnight' }, [])).toEqual(PALETTES.midnight.backdrop);
    expect(backdropColors({ ...look, palette: 'carbon' }, [])[0]).toBe('#ff8000');
    expect(backdropColors({ ...look, palette: 'midnight', backdrop: 'team' }, ['#27f4d2'])[0]).toBe(
      '#27f4d2',
    );
    expect(backdropColors(look, [])).toEqual(['#ff8000', '#1d4ed8', '#7c3aed']);
  });

  it('High Contrast OLED Mode has solid panels whatever the glass setting', () => {
    const vars = appearanceVars({ ...DEFAULT_APPEARANCE, palette: 'oled' });
    expect(vars['--glass-blur']).toBe('0px');
    expect(PALETTE_IDS.filter((id) => PALETTES[id].solid)).toEqual(['oled']);
  });
});
