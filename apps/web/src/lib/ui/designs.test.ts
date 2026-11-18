import { describe, expect, it } from 'vitest';
import { appearanceVars, DEFAULT_APPEARANCE } from './appearance';
import { applyDesign, DEFAULT_DESIGN, isDesign, isNewDesign } from './designs';

describe('designs', () => {
  it('know their own ids and nothing else', () => {
    expect(DEFAULT_DESIGN).toBe('f1');
    expect(isDesign('broadcast')).toBe(true);
    expect(isDesign('studio')).toBe(true);
    expect(isDesign('glass')).toBe(false);
    expect(isDesign(undefined)).toBe(false);
  });

  it('go on the page as data-design, except the F1 design', () => {
    // The page root, as far as applyDesign touches it (the tests run without a DOM).
    const dataset: Record<string, string> = {};
    const root = { dataset } as unknown as HTMLElement;
    applyDesign(root, 'broadcast');
    expect(dataset.design).toBe('broadcast');
    applyDesign(root, 'f1');
    expect('design' in dataset).toBe(false);
    applyDesign(root, 'glass' as never);
    expect('design' in dataset).toBe(false);
  });

  it('share the newer layout in Broadcast and Studio', () => {
    expect(isNewDesign('f1')).toBe(false);
    expect(isNewDesign('broadcast')).toBe(true);
    expect(isNewDesign('studio')).toBe(true);
  });

  it('bring their own corners until the setting is changed', () => {
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, design: 'f1' })['--panel-radius']).toBe('8px');
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, design: 'broadcast' })['--panel-radius']).toBe('12px');
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, design: 'studio' })['--panel-radius']).toBe('16px');
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, design: 'broadcast', radius: 4 })['--panel-radius']).toBe(
      '4px',
    );
  });
});
