import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_USER_PRESETS, PRESETS, useLayout } from './layout';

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
