// Shareable links: a replay moment, the focused drivers and the layout preset.

import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import i18n from '../../i18n';
import { PRESET_IDS, useLayout, type PresetId } from './layout';
import { playbackNow, useSession } from '../session/store';
import { useToast } from './toast';
import { useUi } from './ui';

export function shareUrl(): string {
  const { mode, session, clock } = useSession.getState();
  const { selected, compare } = useUi.getState();
  const { preset } = useLayout.getState();
  const params = new URLSearchParams();
  const tla = (num?: string) =>
    num ? (useSession.getState().state.topics.DriverList?.[num]?.Tla ?? num) : undefined;
  if (mode === 'replay') {
    params.set('t', String(Math.round(playbackNow())));
    if (clock.speed !== 1) params.set('speed', String(clock.speed));
  }
  const drivers = [tla(selected), tla(compare)].filter(Boolean);
  if (drivers.length) params.set('drivers', drivers.join(','));
  // Only built-in presets: the recipient doesn't have this browser's own layouts.
  if ((PRESET_IDS as string[]).includes(preset)) params.set('layout', preset);
  const path = mode === 'replay' && session ? `/replays/${session.id}` : '/';
  const qs = params.toString();
  return `${location.origin}${path}${qs ? `?${qs}` : ''}`;
}

export async function copyShareLink(): Promise<void> {
  const url = shareUrl();
  try {
    await navigator.clipboard.writeText(url);
    useToast.getState().show(i18n.t('share.copied'));
  } catch {
    window.prompt(i18n.t('share.copyManually'), url);
  }
}

/** Applies ?drivers= and ?layout= once the session's drivers are known. */
export function useShareParams(): void {
  const [params] = useSearchParams();
  const drivers = useSession((s) => s.state.topics.DriverList);
  useEffect(() => {
    const layout = params.get('layout');
    if (layout && (PRESET_IDS as string[]).includes(layout))
      useLayout.getState().applyPreset(layout as PresetId);
  }, [params]);
  useEffect(() => {
    const wanted = params.get('drivers')?.split(',').filter(Boolean) ?? [];
    if (!wanted.length || !drivers) return;
    const num = (tla: string) =>
      Object.values(drivers).find((d) => d.Tla === tla.toUpperCase())?.RacingNumber ??
      (drivers[tla] ? tla : undefined);
    const [a, b] = wanted.map(num);
    const ui = useUi.getState();
    if (a && ui.selected !== a) ui.select(a);
    if (b && ui.compare !== b) ui.setCompare(b);
    // Only on the first appearance of the driver list for these params.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, Boolean(drivers)]);
}
