import { describe, expect, it } from 'vitest';
import { asList, merge } from './merge';

describe('merge', () => {
  it('merges index-keyed objects into arrays', () => {
    const base = { Messages: [{ Message: 'a' }, { Message: 'b' }] };
    const next = merge(base, { Messages: { '1': { Lap: 3 }, '2': { Message: 'c' } } });
    expect(next.Messages).toEqual([{ Message: 'a' }, { Message: 'b', Lap: 3 }, { Message: 'c' }]);
  });

  it('never mutates inputs and shares untouched branches', () => {
    const base = { Lines: { '1': { Position: '1' }, '44': { Position: '2' } } };
    const patch = { Lines: { '44': { Position: '3' } } };
    const next = merge(base, patch);
    expect(base.Lines['44'].Position).toBe('2');
    expect(next.Lines['44'].Position).toBe('3');
    expect(next.Lines['1']).toBe(base.Lines['1']);
  });

  it('drops _kf markers and applies _deleted', () => {
    const base = { PitTimes: { '27': { Duration: '23.9' }, '77': { Duration: '24.2' } } };
    const next = merge(base, { PitTimes: { _deleted: ['27'] }, _kf: true });
    expect(next).toEqual({ PitTimes: { '77': { Duration: '24.2' } } });
  });

  it('deletes array elements by index', () => {
    expect(merge({ a: [1, 2, 3] }, { a: { _deleted: [1] } })).toEqual({ a: [1, 3] });
  });

  it('replaces arrays and primitives', () => {
    expect(merge({ a: [1, 2] }, { a: [3] })).toEqual({ a: [3] });
    expect(merge({ a: { b: 1 } }, { a: 'x' })).toEqual({ a: 'x' });
    expect(merge(undefined, { a: 1, _kf: true })).toEqual({ a: 1 });
  });
});

describe('asList', () => {
  it('reads arrays and index-keyed objects in order', () => {
    expect(asList([1, 2])).toEqual([1, 2]);
    expect(asList({ '10': 'c', '2': 'b', '0': 'a', _kf: 'x' } as Record<string, string>)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(asList(undefined)).toEqual([]);
  });
});
