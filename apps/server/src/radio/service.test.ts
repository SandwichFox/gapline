import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { F1State } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveSource } from '../live/live-service';
import { silentLogger } from '../log';
import { ClipError, RadioClips } from './clips';
import type { RadioEngineLike } from './engine';
import { RadioService, type RadioMode } from './service';
import { TranscriptStore } from './transcripts';

const BASE = '2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/';
const clip = (name: string) => `${BASE}TeamRadio/${name}.mp3`;

class FakeClips extends RadioClips {
  override async get(p: string): Promise<Buffer> {
    if (p.includes('MISSING')) throw new ClipError(404);
    return Buffer.from(p);
  }
}

describe('RadioService', () => {
  let dir: string;
  let engine: RadioEngineLike & { calls: string[] };
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-radio-'));
    const heard: Record<string, string> = {
      GAS: 'Okay, collision with Gaussley. (engine noise)',
      NOR: 'Copy mate. Turn 12 is fine.',
      SIL: '[BLANK_AUDIO]',
    };
    engine = {
      calls: [],
      async transcribe(mp3) {
        const p = Buffer.from(mp3).toString();
        this.calls.push(`asr ${p.split('/').pop()}`);
        return heard[p.split('/').pop()!.slice(0, 3)] ?? 'Box, box.';
      },
      async translate(sentences) {
        this.calls.push(`mt ${sentences.join(' | ')}`);
        return sentences.map((s) => `DE(${s})`);
      },
    };
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(dir, { recursive: true, force: true });
  });

  function service(mode: RadioMode = 'demand', withEngine = true) {
    const clips = new FakeClips(dir, () => undefined);
    return new RadioService({
      mode,
      clips,
      store: new TranscriptStore(clips.dir),
      engine: withEngine ? engine : undefined,
      translate: true,
      model: 'test/model',
      log: silentLogger,
    });
  }

  it('transcribes what is asked for, cleaned up and translated sentence by sentence', async () => {
    const radio = service();
    const paths = [clip('GAS_10_1'), clip('NOR_1_1'), clip('SIL_1_1')];
    // Hold the engine until pending state has been observed, regardless of machine speed.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transcribe = engine.transcribe.bind(engine);
    vi.spyOn(engine, 'transcribe').mockImplementation(async (mp3) => {
      await gate;
      return transcribe(mp3);
    });
    try {
      await radio.request(paths, ['Pierre', 'Gasly']);
      expect(Object.values(await radio.items(paths)).map((i) => i.state)).toContain('pending');
    } finally {
      release();
    }
    await expect
      .poll(() => radio.items(paths))
      .toEqual({
        [paths[0]!]: {
          state: 'done',
          en: 'Okay, collision with Gasly.',
          de: 'DE(Mate, Okay, collision with Gasly.)',
        },
        [paths[1]!]: {
          state: 'done',
          en: 'Copy mate. Turn 12 is fine.',
          // Led in by "Mate", so that the translation says "du".
          de: 'DE(Mate, Understood.) DE(Mate, corner 12 is fine.)',
        },
        // Nothing was said: no translation.
        [paths[2]!]: { state: 'done', en: '' },
      });
    // Stored next to the clip, with what was heard.
    const stored = JSON.parse(
      await fs.readFile(path.join(dir, 'cache/radio', paths[0]!.replace('.mp3', '.json')), 'utf8'),
    );
    expect(stored).toMatchObject({
      raw: 'Okay, collision with Gaussley. (engine noise)',
      model: 'test/model',
    });
    // Done clips are not done again.
    engine.calls = [];
    const get = vi.spyOn(FakeClips.prototype, 'get');
    await radio.request(paths, []);
    expect(get).not.toHaveBeenCalled();
    expect(engine.calls).toEqual([]);
  });

  it('marks clips that cannot be had as failed and does not retry them', async () => {
    const radio = service();
    const p = clip('MISSING_1_1');
    const get = vi.spyOn(FakeClips.prototype, 'get');
    await radio.request([p, 'not/a/radio/path.mp3'], []);
    await expect.poll(() => radio.items([p])).toEqual({ [p]: { state: 'failed' } });
    expect(get).toHaveBeenCalledTimes(1);
    await radio.request([p], []);
    expect(get).toHaveBeenCalledTimes(1);
    expect(engine.calls).toEqual([]);
  });

  it('does nothing when off or when the speech packages are missing, but serves stored transcripts', async () => {
    const p = clip('NOR_1_1');
    const radio = service();
    await radio.request([p], []);
    await expect.poll(() => radio.items([p])).toMatchObject({ [p]: { state: 'done' } });
    const off = service('off');
    expect(off.status).toBe('off');
    expect(service('live', false).status).toBe('unavailable');
    expect((await off.items([p]))[p]).toMatchObject({ state: 'done' });
    engine.calls = [];
    await off.request([clip('NOR_1_2')], []);
    expect(engine.calls).toEqual([]);
  });

  it('in live mode, transcribes every new clip of the live session', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const fake = Object.assign(new EventEmitter(), {
        timeline: undefined as { head: F1State } | undefined,
      });
      const live = fake as unknown as LiveSource;
      const state = (paths: string[]) =>
        ({
          topics: {
            SessionInfo: { Path: BASE },
            DriverList: { '10': { FirstName: 'Pierre', LastName: 'Gasly' } },
            TeamRadio: {
              Captures: paths.map((Path, i) => ({
                Utc: `2026-10-25T20:0${i}:00Z`,
                RacingNumber: '10',
                Path,
              })),
            },
          },
        }) as unknown as F1State;
      fake.timeline = { head: state(['TeamRadio/GAS_10_1.mp3']) };
      const radio = service('live');
      radio.attach(live);
      fake.timeline = { head: state(['TeamRadio/GAS_10_1.mp3', 'TeamRadio/NOR_1_2.mp3']) };
      fake.emit('append');
      await vi.advanceTimersByTimeAsync(2500);
      vi.useRealTimers();
      await expect
        .poll(() => radio.items([clip('GAS_10_1'), clip('NOR_1_2')]))
        .toMatchObject({
          [clip('GAS_10_1')]: { state: 'done' },
          [clip('NOR_1_2')]: { state: 'done' },
        });
      expect(engine.calls.filter((c) => c.startsWith('asr'))).toEqual([
        'asr GAS_10_1.mp3',
        'asr NOR_1_2.mp3',
      ]);
      // The session's names are used.
      expect((await radio.items([clip('GAS_10_1')]))[clip('GAS_10_1')]).toMatchObject({
        en: 'Okay, collision with Gasly.',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
