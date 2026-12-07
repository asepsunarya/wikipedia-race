/** Addresses remembered at once; past this the oldest window is forgotten first. */
const MAX_KEYS = 10_000;

/**
 * A fixed window per key, in memory: `limit` requests, then none until the window is over.
 * One process serves everything, so there is nothing to share it with.
 */
export class RateLimiter {
  private readonly windows = new Map<string, { startedAt: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, now: number): boolean {
    const current = this.windows.get(key);
    if (current === undefined || now - current.startedAt >= this.windowMs) {
      this.windows.delete(key);
      if (this.windows.size >= MAX_KEYS) this.forgetOldest();
      this.windows.set(key, { startedAt: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= this.limit;
  }

  private forgetOldest(): void {
    const oldest = this.windows.keys().next();
    if (!oldest.done) this.windows.delete(oldest.value);
  }
}
