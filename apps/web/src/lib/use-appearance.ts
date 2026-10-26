import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { supportsRefraction, type Appearance } from './appearance';
import { useSettings } from './settings';
import { useSession } from './store';

/** The appearance settings, and the team colours of the favourite drivers in this session. */
export function useAppearance(): { appearance: Appearance; teamColors: string[] } {
  const appearance = useSettings(
    useShallow((s): Appearance => ({
      design: s.design,
      accent: s.accent,
      backdrop: s.backdrop,
      glass: s.glass,
      reduceTransparency: s.reduceTransparency,
      refraction: s.refraction,
      density: s.density,
      textScale: s.textScale,
      radius: s.radius,
      panelGap: s.panelGap,
    })),
  );
  const favorites = useSettings((s) => s.favorites);
  const drivers = useSession((s) => s.state.topics.DriverList);
  const teamColors = useMemo(() => {
    const byTla = new Map(Object.values(drivers ?? {}).map((d) => [d.Tla, d.TeamColour]));
    return favorites.flatMap((tla) => {
      const c = byTla.get(tla);
      return c ? [`#${c.replace(/^#/, '')}`] : [];
    });
  }, [drivers, favorites]);
  return { appearance, teamColors };
}

/** Whether glass elements bend what is behind them (glass design, option on, Chromium). */
export function useLensOn(): boolean {
  const on = useSettings((s) => s.design === 'glass' && s.refraction && !s.reduceTransparency);
  return on && supportsRefraction();
}
