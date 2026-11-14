import { describe, expect, it } from 'vitest';
import { Memo } from './memo';

describe('memo', () => {
  it('works an answer out once and sends the kept one while it is fresh', async () => {
    let t = 0;
    let loads = 0;
    const memo = new Memo<number>(1000, 8, () => t);
    const load = async () => ++loads;
    expect(await Promise.all([memo.get('a', load), memo.get('a', load)])).toEqual([1, 1]);
    t = 999;
    expect(await memo.get('a', load)).toBe(1);
    expect(loads).toBe(1);
  });

  it('sends an old answer at once and works out the new one behind it', async () => {
    let t = 0;
    let loads = 0;
    let release!: () => void;
    const memo = new Memo<number>(1000, 8, () => t);
    expect(await memo.get('a', async () => ++loads)).toBe(1);
    t = 5000;
    const slow = () => new Promise<number>((r) => (release = () => r(++loads)));
    expect(await memo.get('a', slow)).toBe(1);
    // A second request while the new answer is under way does not start another.
    expect(await memo.get('a', slow)).toBe(1);
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(await memo.get('a', slow)).toBe(2);
  });

  it('keeps the old answer when working out a new one fails', async () => {
    let t = 0;
    const memo = new Memo<string>(1000, 8, () => t);
    await memo.get('a', async () => 'old');
    t = 5000;
    expect(await memo.get('a', () => Promise.reject(new Error('down')))).toBe('old');
    await new Promise((r) => setTimeout(r, 0));
    expect(await memo.get('a', async () => 'unused')).toBe('old');
  });

  it('passes a failure on when there is nothing kept', async () => {
    const memo = new Memo<string>(1000);
    await expect(memo.get('a', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(await memo.get('a', async () => 'ok')).toBe('ok');
  });

  it('drops the longest unused key beyond its size', async () => {
    let loads = 0;
    const memo = new Memo<number>(1000, 2);
    const load = async () => ++loads;
    await memo.get('a', load);
    await memo.get('b', load);
    await memo.get('a', load);
    await memo.get('c', load);
    expect(await memo.get('a', load)).toBe(1);
    expect(await memo.get('b', load)).toBe(4);
  });
});
