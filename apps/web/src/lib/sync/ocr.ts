// The text reader (Tesseract, in a web worker) that reads the timing tower from pictures of the
// broadcast. Everything runs in the browser: pictures never leave the device. The reader and its
// model (a few MB) load from the dashboard itself the first time someone scans (vite.config.ts).

import type { Worker } from 'tesseract.js';
import type { OcrWord } from './read-tower';

let reader: Promise<Worker> | undefined;
let listener: ((progress: number) => void) | undefined;

/** Loads the reader once; `onProgress` hears how far its download is, 0–1. */
export function loadReader(onProgress?: (progress: number) => void): Promise<Worker> {
  listener = onProgress;
  reader ??= (async () => {
    const { createWorker } = (await import('tesseract.js')).default;
    // The worker loads these itself, so they need the full address.
    const base = new URL(__OCR_DIR__, location.href).href;
    const worker = await createWorker('eng', 1 /* LSTM only */, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === 'loading language traineddata' || m.status === 'loading tesseract core')
          listener?.(m.progress);
      },
    });
    await worker.setParameters({
      // Words anywhere on the picture, not paragraphs: the tower is a column of short words.
      tessedit_pageseg_mode: '11' as never,
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,+/',
    });
    return worker;
  })();
  reader.catch(() => (reader = undefined));
  return reader;
}

/** The words in a picture and where they are. */
export async function readWords(picture: HTMLCanvasElement): Promise<OcrWord[]> {
  const worker = await loadReader(listener);
  const { data } = await worker.recognize(picture, {}, { blocks: true, text: false });
  return (data.blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => ({ text: w.text, ...w.bbox })))),
  );
}

/** Frees the reader's memory once scanning is over. */
export async function closeReader(): Promise<void> {
  const r = reader;
  reader = undefined;
  if (r) await (await r.catch(() => undefined))?.terminate();
}

/**
 * A picture prepared for reading: big enough for the tower's small text, in grey, and turned to
 * dark text on light, which the reader reads best (the tower is light text on dark).
 */
export function preparePicture(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  // Small pictures are enlarged; very large ones are reduced, which keeps reading quick.
  const scale = Math.min(2, Math.max(1, 1600 / width), 2400 / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.filter = 'grayscale(1) invert(1) contrast(1.4)';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
