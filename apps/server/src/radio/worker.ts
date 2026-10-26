// Speech recognition and translation in a child process of the server: it stays responsive, a
// crash in native code does not take it down, and the memory is all given back when the process
// ends. The packages come from the radio-ml directory (native code, not bundled), the models from
// disk; the configuration is the first argument, as JSON.

import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { toMono16k } from './decode';

export interface WorkerConfig {
  mlDir: string;
  modelsDir: string;
  asrModel: string;
  translationModel: string;
  threads: number;
  /** ONNX Runtime's memory arena: about twice as fast, but about twice the memory. */
  fast: boolean;
}

export type WorkerRequest =
  | { id: number; type: 'transcribe'; mp3: Uint8Array }
  | { id: number; type: 'translate'; sentences: string[] };

export type WorkerResponse =
  | { id: number; text: string }
  | { id: number; texts: string[] }
  | { id: number; error: string }
  | { log: string };

type Pipe = (input: unknown, opts?: Record<string, unknown>) => Promise<unknown>;
interface Transformers {
  pipeline(task: string, model: string, opts: Record<string, unknown>): Promise<Pipe>;
  env: { allowRemoteModels: boolean; allowLocalModels: boolean; localModelPath: string };
}
interface Decoder {
  ready: Promise<void>;
  decode(data: Uint8Array): { channelData: Float32Array[]; sampleRate: number };
  /** Asynchronous: decoding before it finishes goes wrong. */
  reset(): Promise<void>;
}

const cfg = JSON.parse(process.argv[2]!) as WorkerConfig;
const req = createRequire(path.join(cfg.mlDir, 'package.json'));
const send = (msg: WorkerResponse) => process.send!(msg);

// transformers.js reports on the console; pass it on to the server's log instead.
console.log = console.info = console.warn = (...args: unknown[]) => send({ log: args.join(' ') });
// Without the server there is nothing to do.
process.on('disconnect', () => process.exit(0));

let tf: Transformers | undefined;
let asr: Promise<Pipe> | undefined;
let mt: Promise<Pipe> | undefined;
let decoder: Promise<Decoder> | undefined;

function transformers(): Transformers {
  if (!tf) {
    tf = req('@huggingface/transformers') as Transformers;
    tf.env.allowRemoteModels = false;
    tf.env.allowLocalModels = true;
    tf.env.localModelPath = cfg.modelsDir;
  }
  return tf;
}

const session_options = {
  intraOpNumThreads: cfg.threads,
  interOpNumThreads: 1,
  enableCpuMemArena: cfg.fast,
};

async function mpeg(): Promise<Decoder> {
  const mod = (await import(pathToFileURL(req.resolve('mpg123-decoder')).href)) as {
    MPEGDecoder: new () => Decoder;
  };
  const d = new mod.MPEGDecoder();
  await d.ready;
  return d;
}

async function transcribe(mp3: Uint8Array): Promise<string> {
  const d = await (decoder ??= mpeg());
  let decoded: { channelData: Float32Array[]; sampleRate: number };
  try {
    decoded = d.decode(mp3);
  } finally {
    await d.reset();
  }
  const { channelData, sampleRate } = decoded;
  const audio = toMono16k(channelData, sampleRate);
  if (!audio.length) return '';
  const pipe = await (asr ??= transformers().pipeline('automatic-speech-recognition', cfg.asrModel, {
    dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' },
    session_options,
  }));
  const out = (await pipe(audio, { chunk_length_s: 30, stride_length_s: 5 })) as { text: string };
  return out.text.trim();
}

async function translate(sentences: string[]): Promise<string[]> {
  const pipe = await (mt ??= transformers().pipeline('translation', cfg.translationModel, {
    dtype: 'q8',
    session_options,
  }));
  const out: string[] = [];
  for (const s of sentences)
    out.push(((await pipe(s)) as { translation_text: string }[])[0]!.translation_text);
  return out;
}

process.on('message', async (msg: WorkerRequest) => {
  try {
    if (msg.type === 'transcribe') send({ id: msg.id, text: await transcribe(msg.mp3) });
    else send({ id: msg.id, texts: await translate(msg.sentences) });
  } catch (e) {
    send({ id: msg.id, error: (e as Error).message });
  }
});
