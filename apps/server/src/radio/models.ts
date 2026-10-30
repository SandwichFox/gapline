// The speech and translation models, downloaded from Hugging Face on first use. transformers.js
// would fetch them itself, but its fetch ignores HTTPS_PROXY; this one goes through ours.

import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { httpFetch } from '../http';
import type { Logger } from '../log';

export const SMALL_ASR_MODEL = 'onnx-community/whisper-small.en';
export const BASE_ASR_MODEL = 'onnx-community/whisper-base.en';

/**
 * Whisper small.en where the machine has room for it (4 cores, 6 GB, counting a container's
 * limit), base.en elsewhere. small.en hears team radio far better (names, numbers, penalties) but
 * takes about twice the time and memory.
 */
export function defaultAsrModel(
  cores = os.availableParallelism(),
  memory = Math.min(os.totalmem(), process.constrainedMemory() || Infinity),
): string {
  return cores >= 4 && memory >= 6 * 1024 ** 3 ? SMALL_ASR_MODEL : BASE_ASR_MODEL;
}
export const TRANSLATION_MODEL = 'Xenova/opus-mt-en-de';
const HUB = 'https://huggingface.co';

export function isModelId(id: string): boolean {
  return /^[\w-]+\/[\w.-]+$/.test(id) && !id.includes('..');
}

/**
 * The files transformers.js reads, at the precision the worker loads them: Whisper's encoder at
 * full precision (quantised, it makes things up on noisy radio), the rest quantised.
 */
export function modelFiles(asrModel: string, translate: boolean): { repo: string; file: string }[] {
  const of = (repo: string, files: string[]) => files.map((file) => ({ repo, file }));
  return [
    ...of(asrModel, [
      'config.json',
      'generation_config.json',
      'preprocessor_config.json',
      'tokenizer.json',
      'tokenizer_config.json',
      'onnx/encoder_model.onnx',
      'onnx/decoder_model_merged_quantized.onnx',
    ]),
    ...(translate
      ? of(TRANSLATION_MODEL, [
          'config.json',
          'generation_config.json',
          'tokenizer.json',
          'tokenizer_config.json',
          'onnx/encoder_model_quantized.onnx',
          'onnx/decoder_model_merged_quantized.onnx',
        ])
      : []),
  ];
}

/** Downloads the files that are not there yet; each lands under its final name only when complete. */
export async function ensureModels(
  dir: string,
  files: { repo: string; file: string }[],
  log: Logger,
  fetchFn: typeof httpFetch = httpFetch,
): Promise<void> {
  const missing: { repo: string; file: string }[] = [];
  for (const f of files) {
    const st = await fs.stat(path.join(dir, f.repo, f.file)).catch(() => undefined);
    if (!st?.size) missing.push(f);
  }
  if (!missing.length) return;
  log.info({ files: missing.length }, 'downloading radio transcription models');
  for (const { repo, file } of missing) {
    const target = path.join(dir, repo, file);
    const res = await fetchFn(`${HUB}/${repo}/resolve/main/${file}`);
    if (!res.ok || !res.body) throw new Error(`model download ${repo}/${file}: ${res.status}`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const part = `${target}.part`;
    await pipeline(Readable.fromWeb(res.body as ReadableStream), createWriteStream(part));
    const expected = Number(res.headers.get('content-length'));
    const { size } = await fs.stat(part);
    if (expected && size !== expected) {
      await fs.rm(part, { force: true });
      throw new Error(`model download ${repo}/${file}: got ${size} of ${expected} bytes`);
    }
    await fs.rename(part, target);
  }
  log.info({ dir }, 'radio transcription models ready');
}
