// Whisper listens at 16 kHz in mono; team radio comes as 48 kHz mp3.

export const WHISPER_RATE = 16_000;

/** Mono samples at 16 kHz from decoded channels: averaged over each output sample's span. */
export function toMono16k(channels: readonly Float32Array[], sampleRate: number): Float32Array {
  const len = Math.min(...channels.map((c) => c.length));
  const mono = new Float32Array(len);
  for (const c of channels) for (let i = 0; i < len; i++) mono[i]! += c[i]! / channels.length;
  if (sampleRate === WHISPER_RATE || !len) return mono;
  const ratio = sampleRate / WHISPER_RATE;
  const out = new Float32Array(Math.floor(len / ratio));
  if (ratio < 1) {
    // Upsampling: linear interpolation.
    for (let i = 0; i < out.length; i++) {
      const x = i * ratio;
      const j = Math.floor(x);
      out[i] = mono[j]! + (mono[Math.min(j + 1, len - 1)]! - mono[j]!) * (x - j);
    }
    return out;
  }
  // Downsampling: the area under the input over each output sample (a box low-pass).
  for (let i = 0; i < out.length; i++) {
    const from = i * ratio;
    const to = from + ratio;
    let sum = 0;
    for (let j = Math.floor(from); j < Math.min(Math.ceil(to), len); j++)
      sum += mono[j]! * (Math.min(j + 1, to) - Math.max(j, from));
    out[i] = sum / ratio;
  }
  return out;
}
