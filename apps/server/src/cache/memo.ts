// Finished answers kept in memory, for endpoints that put one together from many cached pieces
// (a season's pit stops read a few dozen files and match them up). A fresh answer is sent as it is;
// an older one is still sent at once while a new one is worked out behind it, so only the very first
// request for a key waits.

export class Memo<T> {
  private readonly entries = new Map<string, { at: number; value: T }>();
  private readonly inflight = new Map<string, Promise<T>>();

  constructor(
    /** How long an answer counts as fresh. */
    private readonly freshMs: number,
    /** At most this many keys are kept; the longest unused goes first. */
    private readonly maxEntries = 32,
    private readonly now: () => number = Date.now,
  ) {}

  /** The kept answer for `key` (worked out again behind it once older than fresh), or a new one. */
  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit) {
      // Most recently used last, so the first key is the one to drop.
      this.entries.delete(key);
      this.entries.set(key, hit);
      if (this.now() - hit.at > this.freshMs) void this.refresh(key, load).catch(() => undefined);
      return Promise.resolve(hit.value);
    }
    return this.refresh(key, load);
  }

  /** Works out `key` again (once at a time) and keeps the answer. */
  refresh(key: string, load: () => Promise<T>): Promise<T> {
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = load()
      .then((value) => {
        this.entries.delete(key);
        this.entries.set(key, { at: this.now(), value });
        while (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }
}
