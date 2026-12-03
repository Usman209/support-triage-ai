// Sliding-window rate limiter (task 8.3): at most `limit` requests per client in any
// `windowMs` period. In memory, so it is per API process: fine for one instance; several
// instances (Kubernetes replicas, task 9) need a shared store such as Redis.
// Pure logic with an injectable clock, so it is tested without waiting a real minute.

export interface RateDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the oldest request leaves the window (0 when allowed). */
  retryAfterSeconds: number;
}

export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  check(key: string): RateDecision {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((at) => at > t - this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      const oldest = recent[0] ?? t;
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.windowMs - t) / 1000)),
      };
    }
    recent.push(t);
    this.hits.set(key, recent);
    // Forget idle clients now and then, so the map cannot grow forever.
    if (this.hits.size > 10_000) this.prune(t);
    return {
      allowed: true,
      limit: this.limit,
      remaining: this.limit - recent.length,
      retryAfterSeconds: 0,
    };
  }

  private prune(t: number) {
    for (const [key, times] of this.hits) {
      if (!times.some((at) => at > t - this.windowMs)) this.hits.delete(key);
    }
  }
}
