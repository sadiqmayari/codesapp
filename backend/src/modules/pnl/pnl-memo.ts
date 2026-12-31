/** The part of CacheService this needs (kept small so it can be tested alone). */
interface Store {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlSeconds: number): void;
}

/**
 * Saved figures with "one at a time" work: two callers asking for the same
 * figure at once (the statement and the six-month table both need this month)
 * share one calculation. A calculation that fails is never saved.
 */
export class PnlMemo {
  private readonly running = new Map<string, Promise<unknown>>();

  constructor(private readonly store: Store) {}

  async get<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
    const hit = this.store.get<T>(key);
    if (hit !== undefined) return hit;
    const busy = this.running.get(key);
    if (busy) return busy as Promise<T>;
    const work = fn()
      .then((v) => {
        this.store.set(key, v, ttlSeconds);
        return v;
      })
      .finally(() => this.running.delete(key));
    this.running.set(key, work);
    return work;
  }
}
