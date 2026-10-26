import { describe, expect, it } from 'vitest';
import { RadioQueue } from './queue';

const order = (q: RadioQueue) => {
  const out: string[] = [];
  for (let j = q.shift(); j; j = q.shift()) out.push(`${j.path}:${j.priority}`);
  return out;
};

describe('RadioQueue', () => {
  it('puts live clips first, the most urgent of each request first', () => {
    const q = new RadioQueue();
    q.push(['d1', 'd2'], [], 'demand');
    q.push(['l1', 'l2'], [], 'live');
    q.push(['d3'], [], 'demand');
    expect(order(q)).toEqual(['l1:live', 'l2:live', 'd3:demand', 'd1:demand', 'd2:demand']);
  });

  it('moves a clip up instead of adding it twice, and a live clip stays live', () => {
    const q = new RadioQueue();
    q.push(['a', 'b'], [], 'live');
    q.push(['b', 'c'], [], 'demand');
    expect(q.size).toBe(3);
    expect(order(q)).toEqual(['b:live', 'a:live', 'c:demand']);
  });

  it('drops the least urgent when full', () => {
    const q = new RadioQueue(3);
    q.push(['a', 'b', 'c'], [], 'demand');
    q.push(['x'], [], 'live');
    expect(order(q)).toEqual(['x:live', 'a:demand', 'b:demand']);
  });
});
