// Runs the speech models in a child process that starts on first use and ends after a while
// without work, which gives all its memory back (about 0.8 GB with both models, 1.6 GB when
// fast). A worker thread would not do: onnxruntime cannot be loaded again once one has ended.

import { fork, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Logger } from '../log';
import { ensureModels, modelFiles, TRANSLATION_MODEL } from './models';
import type { WorkerConfig, WorkerRequest, WorkerResponse } from './worker';

export interface RadioEngineLike {
  transcribe(mp3: Uint8Array): Promise<string>;
  translate(sentences: string[]): Promise<string[]>;
}

/** Whether the speech packages are installed (`npm --prefix apps/server/radio-ml ci`). */
export function radioPackagesInstalled(mlDir: string): boolean {
  try {
    const req = createRequire(path.join(mlDir, 'package.json'));
    req.resolve('@huggingface/transformers');
    req.resolve('mpg123-decoder');
    return true;
  } catch {
    return false;
  }
}

/** Bundled, the worker is its own file next to the server; in development it runs from source. */
function spawn(cfg: WorkerConfig): ChildProcess {
  const fromSource = import.meta.url.endsWith('.ts');
  const file = fileURLToPath(new URL(fromSource ? './worker.ts' : './radio-worker.js', import.meta.url));
  return fork(file, [JSON.stringify(cfg)], {
    serialization: 'advanced',
    // Not the server's flags; a bound on the JavaScript heap in case something runs away.
    execArgv: [...(fromSource ? ['--import', import.meta.resolve('tsx')] : []), '--max-old-space-size=1024'],
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
}

const IDLE_MS = 10 * 60_000;
/** After a failed model download, wait this long before trying again. */
const RETRY_MS = 5 * 60_000;

type Distribute<T> = T extends unknown ? Omit<T, 'id'> : never;

export class RadioEngine implements RadioEngineLike {
  private child?: ChildProcess;
  private seq = 0;
  private readonly pending = new Map<
    number,
    { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void }
  >();
  private idle?: NodeJS.Timeout;
  private models?: Promise<void>;

  constructor(
    private readonly opts: {
      mlDir: string;
      modelsDir: string;
      asrModel: string;
      translate: boolean;
      threads: number;
      fast: boolean;
      log: Logger;
      idleMs?: number;
    },
  ) {}

  private async start(): Promise<ChildProcess> {
    const { opts } = this;
    this.models ??= ensureModels(opts.modelsDir, modelFiles(opts.asrModel, opts.translate), opts.log).catch(
      (e: unknown) => {
        setTimeout(() => (this.models = undefined), RETRY_MS).unref();
        throw e;
      },
    );
    await this.models;
    if (this.child) return this.child;
    const child = spawn({
      mlDir: opts.mlDir,
      modelsDir: opts.modelsDir,
      asrModel: opts.asrModel,
      translationModel: TRANSLATION_MODEL,
      threads: opts.threads,
      fast: opts.fast,
    });
    child.on('message', (msg: WorkerResponse) => {
      if ('log' in msg) return opts.log.debug({ worker: msg.log }, 'radio worker');
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      p?.resolve(msg);
      if (!this.pending.size) this.scheduleIdle();
    });
    const fail = (e: Error) => {
      if (this.child === child) this.child = undefined;
      for (const p of this.pending.values()) p.reject(e);
      this.pending.clear();
    };
    child.on('error', fail);
    child.on('exit', (code, signal) => fail(new Error(`radio worker exited (${signal ?? code})`)));
    opts.log.info({ model: opts.asrModel, threads: opts.threads, fast: opts.fast }, 'radio worker started');
    this.child = child;
    return child;
  }

  private scheduleIdle(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      if (this.pending.size || !this.child) return;
      this.opts.log.info({}, 'radio worker idle; unloading models');
      this.child.kill();
      this.child = undefined;
    }, this.opts.idleMs ?? IDLE_MS);
    this.idle.unref();
  }

  private async call(req: Distribute<WorkerRequest>): Promise<WorkerResponse> {
    clearTimeout(this.idle);
    const child = await this.start();
    const id = ++this.seq;
    const res = await new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      child.send({ ...req, id });
    });
    if ('error' in res) throw new Error(res.error);
    return res;
  }

  async transcribe(mp3: Uint8Array): Promise<string> {
    const res = await this.call({ type: 'transcribe', mp3 });
    return 'text' in res ? res.text : '';
  }

  async translate(sentences: string[]): Promise<string[]> {
    const res = await this.call({ type: 'translate', sentences });
    return 'texts' in res ? res.texts : [];
  }

  async stop(): Promise<void> {
    clearTimeout(this.idle);
    this.child?.kill();
    this.child = undefined;
  }
}
