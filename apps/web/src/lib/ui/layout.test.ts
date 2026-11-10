import { beforeEach, describe, expect, it } from 'vitest';
import { PANELS } from '../../panels/registry';
import { MAX_USER_PRESETS, PRESETS, restoreLayout, useLayout } from './layout';

describe('user layout presets', () => {
  beforeEach(() => useLayout.setState({ preset: 'race', placements: PRESETS.race, userPresets: [] }));

  it('saves, applies, renames, overwrites and deletes named layouts', () => {
    const layout = useLayout.getState();
    layout.applyPreset('minimal');
    const id = layout.saveUserPreset('  My wall  ')!;
    expect(useLayout.getState().preset).toBe(`user:${id}`);
    expect(useLayout.getState().userPresets).toEqual([{ id, name: 'My wall', placements: PRESETS.minimal }]);

    layout.applyPreset('race');
    layout.applyUserPreset(id);
    expect(useLayout.getState().placements).toEqual(PRESETS.minimal);

    layout.renameUserPreset(id, 'Sunday');
    layout.renameUserPreset(id, '   ');
    expect(useLayout.getState().userPresets[0]!.name).toBe('Sunday');

    layout.applyPreset('strategy');
    layout.overwriteUserPreset(id);
    expect(useLayout.getState().userPresets[0]!.placements).toEqual(PRESETS.strategy);

    layout.deleteUserPreset(id);
    expect(useLayout.getState()).toMatchObject({ userPresets: [], preset: 'custom' });
  });

  it('keeps the list within its limit and ignores empty names', () => {
    const layout = useLayout.getState();
    expect(layout.saveUserPreset('')).toBeUndefined();
    for (let i = 0; i < MAX_USER_PRESETS; i++) expect(layout.saveUserPreset(`L${i}`)).toBeDefined();
    expect(layout.saveUserPreset('one more')).toBeUndefined();
    expect(useLayout.getState().userPresets).toHaveLength(MAX_USER_PRESETS);
  });
});

describe('built-in presets', () => {
  it('fit the 12 columns without overlapping, and give every panel the room it needs', () => {
    for (const [id, placements] of Object.entries(PRESETS)) {
      const taken = new Map<string, string>();
      for (const p of placements) {
        expect(p.x + p.w, `${id}: ${p.i}`).toBeLessThanOrEqual(12);
        expect(p.w, `${id}: ${p.i}`).toBeGreaterThanOrEqual(PANELS[p.i].minW ?? 1);
        expect(p.h, `${id}: ${p.i}`).toBeGreaterThanOrEqual(PANELS[p.i].minH ?? 1);
        for (let x = p.x; x < p.x + p.w; x++)
          for (let y = p.y; y < p.y + p.h; y++) {
            expect(taken.get(`${x},${y}`), `${id}: ${p.i} at ${x},${y}`).toBeUndefined();
            taken.set(`${x},${y}`, p.i);
          }
      }
    }
  });

  it('come back as currently defined; custom layouts stay as they were', () => {
    const current = useLayout.getState();
    const old = [{ i: 'timing', x: 0, y: 0, w: 8, h: 22 }];
    expect(restoreLayout({ preset: 'quali', placements: old }, current)).toMatchObject({
      preset: 'quali',
      placements: PRESETS.quali,
    });
    expect(restoreLayout({ preset: 'custom', placements: old }, current)).toMatchObject({
      preset: 'custom',
      placements: old,
    });
  });
});
