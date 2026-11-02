import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Response } from 'undici';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { ensureModels, isModelId, modelFiles } from './models';

describe('models', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-models-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('lists the files of the recogniser and, if wanted, the translator', () => {
    const asr = modelFiles('onnx-community/whisper-base.en', false);
    expect(asr.map((f) => f.file)).toContain('onnx/encoder_model.onnx');
    expect(asr.every((f) => f.repo === 'onnx-community/whisper-base.en')).toBe(true);
    expect(
      modelFiles('onnx-community/whisper-base.en', true).some((f) => f.repo === 'Xenova/opus-mt-en-de'),
    ).toBe(true);
    expect(isModelId('onnx-community/whisper-small.en')).toBe(true);
    expect(isModelId('../etc')).toBe(false);
    expect(isModelId('a/../../b')).toBe(false);
  });

  it('downloads what is missing, under its final name only when complete', async () => {
    const files = [
      { repo: 'o/m', file: 'config.json' },
      { repo: 'o/m', file: 'onnx/model.onnx' },
    ];
    await fs.mkdir(path.join(dir, 'o/m'), { recursive: true });
    await fs.writeFile(path.join(dir, 'o/m/config.json'), '{}');
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(url);
      return new Response('weights', { headers: { 'content-length': '7' } });
    }) as never;
    await ensureModels(dir, files, silentLogger, fetchFn);
    expect(urls).toEqual(['https://huggingface.co/o/m/resolve/main/onnx/model.onnx']);
    expect(await fs.readFile(path.join(dir, 'o/m/onnx/model.onnx'), 'utf8')).toBe('weights');

    // A cut-off download leaves nothing behind.
    const short = (async () => new Response('wei', { headers: { 'content-length': '7' } })) as never;
    await expect(ensureModels(dir, [{ repo: 'o/m', file: 'x.onnx' }], silentLogger, short)).rejects.toThrow(
      /got 3 of 7/,
    );
    await expect(fs.stat(path.join(dir, 'o/m/x.onnx'))).rejects.toThrow();
    const missing = (async () => new Response('no', { status: 404 })) as never;
    await expect(ensureModels(dir, [{ repo: 'o/m', file: 'y.onnx' }], silentLogger, missing)).rejects.toThrow(
      /404/,
    );
  });
});
