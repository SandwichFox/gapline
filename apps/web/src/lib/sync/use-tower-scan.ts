// Scanning the broadcast's timing tower to find the stream's delay: pictures come from a shared
// tab or window, the camera or a photo; each is read in the browser and compared with how live
// timing's tower changed over the last minutes (GET /api/live/tower-log).

import { findStreamDelay, type StreamDelay, type TowerLog, type TowerReading } from '@gapline/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../data/api';
import { playbackNow, useSession } from '../session/store';
import { closeReader, loadReader, preparePicture, readWords } from './ocr';
import { readTower } from './read-tower';

export type ScanSource = 'screen' | 'camera' | 'photo';

export type ScanProblem = 'denied' | 'unsupported' | 'reader' | 'no-session' | 'black';

export interface ScanState {
  source?: ScanSource;
  /** Download of the reader, 0–1, while it loads. */
  loading?: number;
  /** Drivers read in the latest picture (0: no tower found), once there is one. */
  lastRead?: number;
  pictures: number;
  result?: StreamDelay;
  problem?: ScanProblem;
}

/** Pictures older than this are dropped: a stream's delay can change when it rebuffers. */
const KEEP_MS = 120_000;
const KEEP_READINGS = 12;
/** How far back live timing is searched, and so the longest delay that can be found. */
const MAX_DELAY_MS = 300_000;
/** A fresh tower log is fetched when the last is older than this. */
const LOG_REFRESH_MS = 4000;
/** Time between pictures from a video. */
const PAUSE_MS = 800;

/** The time at the live edge of the data, on F1's clock. */
function liveEdge(): number {
  const { clock } = useSession.getState();
  return playbackNow(clock) + clock.delayMs;
}

function driverCodes(): { num: string; tla: string }[] {
  const list = useSession.getState().state.topics.DriverList ?? {};
  return Object.entries(list).flatMap(([num, d]) => (d?.Tla ? [{ num, tla: d.Tla }] : []));
}

/** Whether a picture is (almost) entirely black, as protected video often comes out when shared. */
function isBlack(canvas: HTMLCanvasElement): boolean {
  const small = document.createElement('canvas');
  small.width = 32;
  small.height = 18;
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, 32, 18);
  const px = ctx.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += px[i]!;
  // The picture is inverted for reading, so black came out white.
  return sum / (px.length / 4) > 250;
}

export const canCapture = {
  screen: () => window.isSecureContext && typeof navigator.mediaDevices?.getDisplayMedia === 'function',
  camera: () => window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === 'function',
};

export function useTowerScan() {
  const [scan, setScan] = useState<ScanState>({ pictures: 0 });
  const readings = useRef<TowerReading[]>([]);
  const log = useRef<{ log: TowerLog; at: number }>(undefined);
  const stream = useRef<MediaStream>(undefined);
  const video = useRef<HTMLVideoElement>(null);
  /** Bumped to end the running picture loop. */
  const run = useRef(0);

  const update = (s: Partial<ScanState>) => setScan((prev) => ({ ...prev, ...s }));

  const fetchLog = async (): Promise<TowerLog | undefined> => {
    if (log.current && performance.now() - log.current.at < LOG_REFRESH_MS) return log.current.log;
    try {
      const l = await api<TowerLog>(`/api/live/tower-log?window=${MAX_DELAY_MS}`);
      log.current = { log: l, at: performance.now() };
      return l;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) update({ problem: 'no-session' });
      return log.current?.log;
    }
  };

  /** Reads one picture taken when the live edge was at `at` and updates the result. */
  const read = async (picture: HTMLCanvasElement, at: number) => {
    if (isBlack(picture)) {
      update({ problem: 'black', lastRead: 0 });
      return;
    }
    const rows = readTower(await readWords(picture), driverCodes());
    const now = liveEdge();
    if (rows.length > 0) {
      readings.current = [...readings.current, { at, rows }]
        .filter((r) => now - r.at <= KEEP_MS)
        .slice(-KEEP_READINGS);
    }
    const l = await fetchLog();
    const result = l ? findStreamDelay(l, readings.current, { maxDelayMs: MAX_DELAY_MS }) : undefined;
    setScan((prev) => ({
      ...prev,
      lastRead: rows.length,
      pictures: prev.pictures + 1,
      result: result ?? prev.result,
      problem: prev.problem === 'black' ? undefined : prev.problem,
    }));
  };

  const prepare = async (source: ScanSource): Promise<boolean> => {
    update({ source, problem: undefined, loading: 0 });
    try {
      await loadReader((p) => update({ loading: p }));
      update({ loading: undefined });
      return true;
    } catch {
      update({ loading: undefined, problem: 'reader' });
      return false;
    }
  };

  const stopStream = () => {
    run.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = undefined;
    if (video.current) video.current.srcObject = null;
  };

  const startVideo = useCallback(async (source: 'screen' | 'camera') => {
    stopStream();
    const id = run.current;
    let media: MediaStream;
    try {
      media =
        source === 'screen'
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
          : await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
              audio: false,
            });
    } catch (e) {
      update({
        source,
        problem: e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'unsupported',
      });
      return;
    }
    stream.current = media;
    // Sharing ended from the browser's own controls.
    media.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (run.current === id) stop();
    });
    const v = video.current;
    if (!v) return;
    v.srcObject = media;
    await v.play().catch(() => undefined);
    if (!(await prepare(source)) || run.current !== id) return;
    while (run.current === id) {
      if (v.videoWidth > 0) {
        const at = liveEdge();
        await read(preparePicture(v, v.videoWidth, v.videoHeight), at).catch(() => undefined);
      }
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A photo of the TV, or a screenshot: dated by when it was taken, if that was recently. */
  const readPhoto = useCallback(async (file: File) => {
    stopStream();
    const age = Date.now() - file.lastModified;
    const at = liveEdge() - (age >= 0 && age < 10 * 60_000 ? age : 0);
    if (!(await prepare('photo'))) return;
    try {
      const image = await createImageBitmap(file);
      await read(preparePicture(image, image.width, image.height), at);
      image.close();
    } catch {
      update({ lastRead: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = useCallback(() => {
    stopStream();
    update({ source: undefined, loading: undefined });
  }, []);

  /** Starts over, for when the stream has jumped. */
  const reset = useCallback(() => {
    readings.current = [];
    setScan((prev) => ({ source: prev.source, pictures: 0 }));
  }, []);

  useEffect(
    () => () => {
      stopStream();
      void closeReader();
    },
    [],
  );

  return { scan, video, startVideo, readPhoto, stop, reset };
}
