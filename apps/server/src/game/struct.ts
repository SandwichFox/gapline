// Packed little-endian C structs, described once and read (or, for tests and the demo, written)
// from that description. The game's packets are declared this way in spec.ts, mirroring EA's spec.

type Prim = 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'f32' | 'f64' | 'u64';

/** [name, type] | [name, type, count] | [name, 'str', bytes]; a type may be a nested struct. */
export type Field =
  | readonly [string, Prim | Struct]
  | readonly [string, Prim | Struct, number]
  | readonly [string, 'str', number];
export type Struct = readonly Field[];

type One<T> = T extends Struct ? Read<T> : T extends 'u64' ? bigint : number;
type ValueOf<F> = F extends readonly [string, 'str', number]
  ? string
  : F extends readonly [string, infer T, number]
    ? One<T>[]
    : F extends readonly [string, infer T]
      ? One<T>
      : never;
/** The object a struct reads as. */
export type Read<S extends Struct> = { [F in S[number] as F[0]]: ValueOf<F> };

const SIZE: Record<Prim, number> = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, f32: 4, f64: 8, u64: 8 };

export function sizeOf(s: Struct): number {
  let n = 0;
  for (const [, type, count] of s) {
    const one = type === 'str' ? 1 : typeof type === 'string' ? SIZE[type] : sizeOf(type);
    n += one * (count ?? 1);
  }
  return n;
}

const utf8 = new TextDecoder();

function readPrim(v: DataView, o: number, type: Prim): number | bigint {
  switch (type) {
    case 'u8':
      return v.getUint8(o);
    case 'i8':
      return v.getInt8(o);
    case 'u16':
      return v.getUint16(o, true);
    case 'i16':
      return v.getInt16(o, true);
    case 'u32':
      return v.getUint32(o, true);
    case 'f32':
      return v.getFloat32(o, true);
    case 'f64':
      return v.getFloat64(o, true);
    case 'u64':
      return v.getBigUint64(o, true);
  }
}

function writePrim(v: DataView, o: number, type: Prim, value: number | bigint): void {
  switch (type) {
    case 'u8':
      return v.setUint8(o, Number(value));
    case 'i8':
      return v.setInt8(o, Number(value));
    case 'u16':
      return v.setUint16(o, Number(value), true);
    case 'i16':
      return v.setInt16(o, Number(value), true);
    case 'u32':
      return v.setUint32(o, Number(value), true);
    case 'f32':
      return v.setFloat32(o, Number(value), true);
    case 'f64':
      return v.setFloat64(o, Number(value), true);
    case 'u64':
      return v.setBigUint64(o, BigInt(value), true);
  }
}

/** Reads a struct at `offset`. */
export function read<S extends Struct>(s: S, v: DataView, offset = 0): Read<S> {
  const out: Record<string, unknown> = {};
  let o = offset;
  for (const [name, type, count] of s) {
    if (type === 'str') {
      const bytes = new Uint8Array(v.buffer, v.byteOffset + o, count);
      const end = bytes.indexOf(0);
      out[name] = utf8.decode(end < 0 ? bytes : bytes.subarray(0, end));
      o += count;
      continue;
    }
    const size = typeof type === 'string' ? SIZE[type] : sizeOf(type);
    const one = (at: number) => (typeof type === 'string' ? readPrim(v, at, type) : read(type, v, at));
    if (count === undefined) out[name] = one(o);
    else out[name] = Array.from({ length: count }, (_, i) => one(o + i * size));
    o += size * (count ?? 1);
  }
  return out as Read<S>;
}

/** Writes a struct at `offset`; what `value` leaves out stays zero. */
export function write(s: Struct, value: Record<string, unknown>, v: DataView, offset = 0): void {
  let o = offset;
  for (const [name, type, count] of s) {
    const x = value[name];
    if (type === 'str') {
      // Fixed-size chars: a shorter string ends in zeros, a full-length one has no terminator.
      const bytes = new TextEncoder().encode(String(x ?? '')).subarray(0, count);
      new Uint8Array(v.buffer, v.byteOffset + o, count).set(bytes);
      o += count;
      continue;
    }
    const size = typeof type === 'string' ? SIZE[type] : sizeOf(type);
    const one = (at: number, item: unknown) => {
      if (item === undefined) return;
      if (typeof type === 'string') writePrim(v, at, type, item as number | bigint);
      else write(type, item as Record<string, unknown>, v, at);
    };
    if (count === undefined) one(o, x);
    else (x as unknown[] | undefined)?.slice(0, count).forEach((item, i) => one(o + i * size, item));
    o += size * (count ?? 1);
  }
}
