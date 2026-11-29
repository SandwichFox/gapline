// Turns the words the text reader found in a picture of the broadcast into the timing tower's
// rows: each driver's three-letter code, top to bottom, with the time shown beside it.

export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TowerRow {
  num: string;
  /** The gap or interval beside the code, in ms. */
  ms?: number;
}

/** Digits the reader takes for the letters they look like, in a code. */
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' };

const TIME = /^\+?(\d{1,3})[.,](\d{1,3})S?$/;

/** The driver a word names: a known code, or one letter away from exactly one. */
function matchCode(text: string, codes: Map<string, string>): string | undefined {
  // A position number can run into the code ("1VER").
  const word = text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^\d{1,2}(?=[A-Z0-9]{3}$)/, '');
  if (word.length !== 3) return undefined;
  const code = [...word].map((c) => AS_LETTER[c] ?? c).join('');
  if (!/^[A-Z]{3}$/.test(code)) return undefined;
  const exact = codes.get(code);
  if (exact) return exact;
  let found: string | undefined;
  for (const [tla, num] of codes) {
    let diff = 0;
    for (let i = 0; i < 3; i++) if (tla[i] !== code[i]) diff++;
    if (diff !== 1) continue;
    if (found !== undefined) return undefined;
    found = num;
  }
  return found;
}

function parseTime(text: string): number | undefined {
  const m = TIME.exec(text.toUpperCase().trim());
  if (!m) return undefined;
  return Math.round(Number(`${m[1]}.${m[2]}`) * 1000);
}

/**
 * The tower's rows among the words of a picture. Empty when fewer than three drivers are found:
 * then the picture doesn't show the tower (or not clearly enough).
 */
export function readTower(
  words: readonly OcrWord[],
  drivers: readonly { num: string; tla: string }[],
): TowerRow[] {
  const codes = new Map(drivers.map((d) => [d.tla.toUpperCase(), d.num]));
  const hits = words.flatMap((w) => {
    const num = matchCode(w.text, codes);
    return num ? [{ num, w }] : [];
  });
  if (hits.length < 3) return [];

  // The tower is a column: codes far from where most of them are belong to other graphics.
  const height = median(hits.map((h) => h.w.y1 - h.w.y0));
  const x = median(hits.map((h) => h.w.x0));
  const column = hits.filter((h) => Math.abs(h.w.x0 - x) <= 3 * height).sort((a, b) => a.w.y0 - b.w.y0);

  const times = words.flatMap((w) => {
    const ms = parseTime(w.text);
    return ms === undefined ? [] : [{ ms, w }];
  });
  const rows: TowerRow[] = [];
  const seen = new Set<string>();
  for (const { num, w } of column) {
    if (seen.has(num)) continue;
    seen.add(num);
    const mid = (w.y0 + w.y1) / 2;
    // The time on the same line, to the right of the code and not too far from it.
    let best: { ms: number; dx: number } | undefined;
    for (const t of times) {
      const tMid = (t.w.y0 + t.w.y1) / 2;
      const dx = t.w.x0 - w.x1;
      if (Math.abs(tMid - mid) > 0.6 * height || dx < 0 || dx > 15 * height) continue;
      if (!best || dx < best.dx) best = { ms: t.ms, dx };
    }
    rows.push(best ? { num, ms: best.ms } : { num });
  }
  return rows.length >= 3 ? rows : [];
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}
