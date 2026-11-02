// Merging of F1 live timing deltas.
//
// The feed sends a full state once and then partial updates. Updates address array elements with
// object keys holding the index (`{"Messages": {"71": {...}}}`), may remove keys via
// `{"_deleted": ["44"]}`, and carry a `_kf` marker that is not data (applyEvent reads it: a
// keyframe is the topic's whole state, not merged). Merging never mutates its
// inputs: changed paths are copied, untouched branches are shared, so old states stay valid
// (keyframes and React selectors rely on that).

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function merge<T>(target: T, patch: unknown): T {
  return mergeValue(target, patch) as T;
}

function mergeValue(target: unknown, patch: unknown): unknown {
  if (patch === undefined) return target;
  if (!isObj(patch)) return patch;

  if (Array.isArray(target)) {
    let result = target.slice();
    for (const key of Object.keys(patch)) {
      if (key === '_kf') continue;
      if (key === '_deleted') {
        const drop = new Set(toKeys(patch[key]).map(Number));
        result = result.filter((_, i) => !drop.has(i));
        continue;
      }
      const idx = Number(key);
      if (Number.isInteger(idx) && idx >= 0) result[idx] = mergeValue(result[idx], patch[key]);
    }
    return result;
  }

  const result: Obj = isObj(target) ? { ...target } : {};
  for (const key of Object.keys(patch)) {
    if (key === '_kf') continue;
    if (key === '_deleted') {
      for (const k of toKeys(patch[key])) delete result[k];
      continue;
    }
    result[key] = mergeValue(result[key], patch[key]);
  }
  return result;
}

function toKeys(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (isObj(v)) return Object.values(v).map(String);
  return [];
}

/** Arrays in the feed sometimes arrive as index-keyed objects; read either as a list. */
export function asList<T>(v: T[] | Record<string, T> | undefined | null): T[] {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  return Object.keys(v)
    .filter((k) => /^\d+$/.test(k))
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => v[k] as T);
}

/** Element `i` of a list that may be an array or an index-keyed object. */
export function at<T>(v: T[] | Record<string, T> | undefined | null, i: number): T | undefined {
  if (!v) return undefined;
  if (Array.isArray(v)) return v[i];
  return v[String(i)];
}
