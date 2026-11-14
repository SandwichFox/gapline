import { describe, expect, it } from 'vitest';
import { indicatorBox } from './NavIndicator';

describe('the page indicator', () => {
  it('sits under the current link, measured from the bar', () => {
    expect(indicatorBox({ left: 100, width: 800 }, { left: 260, width: 74 })).toEqual({ x: 160, width: 74 });
  });

  it('hides when no current link is shown', () => {
    expect(indicatorBox({ left: 0, width: 800 }, undefined)).toBeNull();
    expect(indicatorBox({ left: 0, width: 800 }, { left: 0, width: 0 })).toBeNull();
  });
});
