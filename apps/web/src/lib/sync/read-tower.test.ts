import { describe, expect, it } from 'vitest';
import { readLap, readTower as read, type OcrWord } from './read-tower';

/** The rows read, without where they were found. */
const readTower = (words: OcrWord[], d: typeof drivers) => read(words, d).map(({ box: _, ...row }) => row);

const drivers = [
  { num: '1', tla: 'VER' },
  { num: '44', tla: 'HAM' },
  { num: '12', tla: 'ANT' },
  { num: '16', tla: 'LEC' },
  { num: '4', tla: 'NOR' },
  { num: '63', tla: 'RUS' },
];

/** Words on a tower's line `row`: position, code and time, laid out as a broadcast does. */
function line(row: number, pos: string, code: string, time?: string, x = 40): OcrWord[] {
  const y0 = 100 + row * 30;
  const at = (text: string, x0: number, w: number): OcrWord => ({ text, x0, y0, x1: x0 + w, y1: y0 + 20 });
  return [at(pos, x, 12), at(code, x + 20, 40), ...(time ? [at(time, x + 110, 40)] : [])];
}

describe('readTower', () => {
  it('says where each row is, from its code to its time', () => {
    const [row] = read(
      [...line(0, '1', 'VER'), ...line(1, '2', 'HAM', '+0.7'), ...line(2, '3', 'ANT')],
      drivers,
    ).slice(1);
    expect(row!.box).toEqual({ x0: 60, y0: 130, x1: 190, y1: 150 });
  });

  it('reads codes top to bottom with the time beside each', () => {
    const words = [
      ...line(1, '2', 'HAM', '+0.7'),
      ...line(0, '1', 'VER', 'Leader'),
      ...line(2, '3', 'ANT', '+2.4'),
      ...line(3, '4', 'LEC', '+12.35'),
    ];
    expect(readTower(words, drivers)).toEqual([
      { num: '1' },
      { num: '44', ms: 700 },
      { num: '12', ms: 2400 },
      { num: '16', ms: 12_350 },
    ]);
  });

  it('puts up with what the reader commonly gets wrong', () => {
    const words = [
      ...line(0, '1', 'VEB', '+1,2'),
      ...line(1, '2', 'H4M', '+3.1'),
      ...line(2, '3', '1LEC'),
      ...line(3, '4', 'N0R', '+5.0'),
      ...line(4, '5', 'RU5', '+6.2'),
    ];
    expect(readTower(words, drivers).map((r) => r.num)).toEqual(['1', '16', '4', '63']);
  });

  it('leaves out codes that belong to other graphics', () => {
    const words = [
      ...line(0, '1', 'VER'),
      ...line(1, '2', 'HAM', '+0.7'),
      ...line(2, '3', 'ANT', '+2.4'),
      // A driver caption elsewhere on the screen.
      { text: 'LEC', x0: 900, y0: 600, x1: 960, y1: 620 },
      { text: '+9.9', x0: 980, y0: 600, x1: 1020, y1: 620 },
    ];
    expect(readTower(words, drivers).map((r) => r.num)).toEqual(['1', '44', '12']);
  });

  it('finds nothing in a picture without the tower', () => {
    expect(readTower([...line(0, '1', 'VER', '+1.0'), ...line(1, '2', 'HAM')], drivers)).toEqual([]);
    expect(readTower([{ text: 'SAFETY', x0: 0, y0: 0, x1: 80, y1: 20 }], drivers)).toEqual([]);
  });
});

describe('readLap', () => {
  const word = (text: string, x0: number): OcrWord => ({ text, x0, y0: 60, x1: x0 + 40, y1: 80 });

  it('reads the lap count as one word or two', () => {
    expect(readLap([word('LAP', 40), word('23/57', 90)], 57)).toEqual({
      lap: 23,
      box: { text: '', x0: 40, y0: 60, x1: 130, y1: 80 },
    });
    expect(readLap([word('LAP23/57', 40)], 57)?.lap).toBe(23);
  });

  it('only trusts a count out of the race’s laps', () => {
    expect(readLap([word('LAP', 40), word('23/67', 90)], 57)).toBeUndefined();
    expect(readLap([word('LAP', 40), word('99/57', 90)], 57)).toBeUndefined();
    expect(readLap([word('LAP23/57', 40)], undefined)).toBeUndefined();
  });
});
