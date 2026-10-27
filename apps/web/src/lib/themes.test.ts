import { describe, expect, it } from 'vitest';
import { applyTheme, baseTheme } from './themes';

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
});
