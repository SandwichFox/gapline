// The radar frames around the live session's circuit, and the rain near it read from the latest frames.

import type { RadarFrame, RadarResponse } from '@gapline/core';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { useSession } from '../session/store';
import { baseTheme } from '../ui/themes';
import { useSettings } from '../ui/settings';
import { api } from './api';
import { useIsGame } from './game';
import { rainTrend, scanRain, tileBlock, tileUrl, type RainNearby } from './radar';

export function useRadar(enabled = true) {
  const circuit = useSession((s) => s.state.topics.SessionInfo?.Meeting?.Circuit);
  const game = useIsGame();
  const query = useQuery({
    queryKey: ['radar', circuit?.Key, circuit?.ShortName],
    queryFn: () =>
      api<RadarResponse>(
        `/api/weather/radar?${new URLSearchParams({ key: String(circuit?.Key ?? ''), name: circuit?.ShortName ?? '' })}`,
      ),
    enabled: enabled && !game && Boolean(circuit),
    staleTime: 120_000,
    refetchInterval: 120_000,
    retry: false,
  });
  return { query, game, hasCircuit: Boolean(circuit) };
}

/** The latest observed frame. */
export const latestFrame = (frames: RadarFrame[]) => frames.findLast((f) => f.kind === 'past') ?? frames.at(-1);

function loadImage(url: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    // The same mode as the map's tiles, so that the browser serves both from one download.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = url;
  });
}

async function scanFrame(data: RadarResponse, frame: RadarFrame) {
  const place = data.place!;
  const block = tileBlock(place.lat, place.lon);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = block.size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  const images = await Promise.all(
    block.tiles.map(async (t) => ({ t, img: await loadImage(tileUrl(data.host, frame.path, block.z, t.x, t.y)) })),
  );
  if (!images.some((i) => i.img)) return undefined;
  for (const { t, img } of images) if (img) ctx.drawImage(img, t.dx, t.dy, 256, 256);
  const pixels = ctx.getImageData(0, 0, block.size, block.size).data;
  return { t: frame.t, ...scanRain(pixels, block.size, block, place.lat, place.lon) };
}

/** Rain at and near the circuit in the latest frame, and how it moved over the 40 minutes before. */
export function useRainNearby(data: RadarResponse | undefined) {
  const past = data?.frames.filter((f) => f.kind === 'past') ?? [];
  const sample = [past.at(-5), past.at(-3), past.at(-1)].filter((f): f is RadarFrame => Boolean(f));
  return useQuery<RainNearby | null>({
    queryKey: ['radar-nearby', data?.place?.id, data?.host, sample.map((f) => f.path)],
    queryFn: async () => {
      const scans = (await Promise.all(sample.map((f) => scanFrame(data!, f)))).filter(
        (s): s is NonNullable<typeof s> => Boolean(s),
      );
      // Only a reading of the latest frame says what's there now.
      if (scans.at(-1)?.t !== sample.at(-1)?.t) return null;
      return rainTrend(scans) ?? null;
    },
    enabled: Boolean(data?.place && sample.length),
    staleTime: Infinity,
    retry: false,
  });
}

const dark = '(prefers-color-scheme: dark)';

/** Whether the page is drawn dark or light, following the system where the theme does. */
export function usePageTheme(): 'dark' | 'light' {
  const theme = useSettings((s) => s.theme);
  const system = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(dark);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => (window.matchMedia(dark).matches ? 'dark' : 'light'),
  );
  return baseTheme(theme) ?? system;
}
