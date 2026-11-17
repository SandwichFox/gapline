import { useShallow } from 'zustand/react/shallow';
import type { Appearance } from './appearance';
import { useSettings } from './settings';
import { PALETTES, type PaletteId } from './themes';

/** The appearance settings. */
export function useAppearance(): Appearance {
  return useSettings(
    useShallow((s): Appearance => ({
      accent: s.accent,
      density: s.density,
      textScale: s.textScale,
      radius: s.radius,
      panelGap: s.panelGap,
      palette: s.theme in PALETTES ? (s.theme as PaletteId) : undefined,
      design: s.design,
    })),
  );
}
