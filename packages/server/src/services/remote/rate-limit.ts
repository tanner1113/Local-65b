export interface RateLimitState {
  failures: number;
  windowStartedAt: number;
}

export class LoginRateLimiter {
  private readonly attempts = new Map<string, RateLimitState>();

  constructor(
    readonly maxFailures = 10,
    readonly windowMs = 15 * 60 * 1000,
  ) {}

  isBlocked(ip: string, now = Date.now()): boolean {
    const state = this.current(ip, now);
    return Boolean(state && state.failures >= this.maxFailures);
  }

  retryAfterSeconds(ip: string, now = Date.now()): number {
    const state = this.current(ip, now);
    if (!state) {
      return 0;
    }
    return Math.max(1, Math.ceil((state.windowStartedAt + this.windowMs - now) / 1000));
  }

  recordFailure(ip: string, now = Date.now()): void {
    const state = this.current(ip, now);
    if (!state) {
      this.attempts.set(ip, { failures: 1, windowStartedAt: now });
      return;
    }
    state.failures += 1;
  }

  recordSuccess(ip: string): void {
    this.attempts.delete(ip);
  }

  private current(ip: string, now: number): RateLimitState | undefined {
    const state = this.attempts.get(ip);
    if (!state) {
      return undefined;
    }
    if (now - state.windowStartedAt >= this.windowMs) {
      this.attempts.delete(ip);
      return undefined;
    }
    return state;
  }
}
