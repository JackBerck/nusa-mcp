import { NusaError } from './errors.js';

export type Clock = () => number;

/** Token bucket. `take()` rejects with rate_limited instead of queueing forever. */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    private readonly now: Clock = Date.now,
  ) {
    this.tokens = capacity;
    this.last = now();
  }

  private refill(): void {
    const t = this.now();
    const add = ((t - this.last) / 1000) * this.refillPerSecond;
    this.tokens = Math.min(this.capacity, this.tokens + add);
    this.last = t;
  }

  /** Returns 0 when a token was taken, otherwise the wait in ms until one is available. */
  tryTake(): number {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return 0;
    }
    return Math.ceil(((1 - this.tokens) / this.refillPerSecond) * 1000);
  }

  /** Wait up to maxWaitMs for a token, otherwise throw rate_limited. */
  async take(maxWaitMs = 2000, sleep = defaultSleep): Promise<void> {
    const wait = this.tryTake();
    if (wait === 0) return;
    if (wait > maxWaitMs) {
      throw new NusaError(
        'rate_limited',
        'Local rate limit for this source reached. Retry later.',
        {
          retryAfterSeconds: Math.ceil(wait / 1000),
        },
      );
    }
    await sleep(wait);
    const again = this.tryTake();
    if (again !== 0) {
      throw new NusaError(
        'rate_limited',
        'Local rate limit for this source reached. Retry later.',
        {
          retryAfterSeconds: Math.ceil(again / 1000),
        },
      );
    }
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type BreakerState = 'closed' | 'open' | 'half_open';

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  private state: BreakerState = 'closed';
  /** Start of the single in-flight half-open probe (0 = none). Expires after cooldownMs. */
  private probeAt = 0;

  constructor(
    private readonly threshold = 5,
    private readonly cooldownMs = 30_000,
    private readonly now: Clock = Date.now,
  ) {}

  get current(): BreakerState {
    if (this.state === 'open' && this.now() - this.openedAt >= this.cooldownMs) {
      this.state = 'half_open';
    }
    return this.state;
  }

  /** Throws circuit_open when calls should be short-circuited. */
  guard(): void {
    if (this.current === 'half_open') {
      const t = this.now();
      if (this.probeAt && t - this.probeAt < this.cooldownMs) {
        throw new NusaError('circuit_open', 'Source is being probed; calls are paused.', {
          retryAfterSeconds: 1,
        });
      }
      this.probeAt = t || 1; // only one probe at a time
      return;
    }
    if (this.current === 'open') {
      const remaining = Math.ceil((this.cooldownMs - (this.now() - this.openedAt)) / 1000);
      throw new NusaError('circuit_open', 'Source is temporarily failing; calls are paused.', {
        retryAfterSeconds: Math.max(1, remaining),
      });
    }
  }

  success(): void {
    this.probeAt = 0;
    this.failures = 0;
    this.state = 'closed';
  }

  failure(): void {
    this.probeAt = 0;
    this.failures += 1;
    if (this.state === 'half_open' || this.failures >= this.threshold) {
      this.state = 'open';
      this.openedAt = this.now();
    }
  }
}

/** Exponential backoff with full jitter. */
export function backoffMs(attempt: number, baseMs = 300, capMs = 5000, rand = Math.random): number {
  return Math.floor(rand() * Math.min(capMs, baseMs * 2 ** attempt));
}
