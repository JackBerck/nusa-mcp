import { NusaError } from '../src/core/errors.js';
import { describe, expect, it } from 'vitest';
import { TtlCache } from '../src/core/cache.js';
import { CircuitBreaker, TokenBucket, backoffMs } from '../src/core/resilience.js';

describe('TtlCache', () => {
  it('hits within ttl and misses after', async () => {
    let t = 0;
    const c = new TtlCache<number>({ now: () => t });
    let n = 0;
    const load = async () => ++n;
    expect((await c.get('k', 1000, 0, load)).cache).toBe('miss');
    expect((await c.get('k', 1000, 0, load)).cache).toBe('hit');
    t = 1500;
    const r = await c.get('k', 1000, 0, load);
    expect(r.cache).toBe('miss');
    expect(r.value).toBe(2);
  });
  it('single-flights concurrent loads', async () => {
    const c = new TtlCache<number>();
    let n = 0;
    const load = async () => {
      await new Promise((r) => setTimeout(r, 10));
      return ++n;
    };
    const rs = await Promise.all([1, 2, 3].map(() => c.get('k', 1000, 0, load)));
    expect(n).toBe(1);
    expect(rs.every((r) => r.value === 1)).toBe(true);
  });
  it('serves stale on error within the stale window and flags it', async () => {
    let t = 0;
    const c = new TtlCache<string>({ now: () => t });
    await c.get('k', 100, 10_000, async () => 'v1');
    t = 500;
    const r = await c.get('k', 100, 10_000, async () => {
      throw new Error('boom');
    });
    expect(r.cache).toBe('stale');
    expect(r.value).toBe('v1');
    expect(r.ageSeconds).toBeGreaterThanOrEqual(0);
  });
  it('never serves stale data for caller or configuration errors', async () => {
    let t = 0;
    const c = new TtlCache<string>({ now: () => t });
    await c.get('k', 100, 10_000, async () => 'v1');
    t = 500;
    await expect(
      c.get('k', 100, 10_000, async () => {
        throw new NusaError('requires_api_key', 'bad key');
      }),
    ).rejects.toMatchObject({ code: 'requires_api_key' });
  });
  it('throws when stale window is exceeded', async () => {
    let t = 0;
    const c = new TtlCache<string>({ now: () => t });
    await c.get('k', 100, 100, async () => 'v1');
    t = 10_000;
    await expect(
      c.get('k', 100, 100, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });
  it('evicts least recently used', async () => {
    const c = new TtlCache<number>({ maxEntries: 2 });
    await c.get('a', 1000, 0, async () => 1);
    await c.get('b', 1000, 0, async () => 2);
    await c.get('a', 1000, 0, async () => 9); // touch a
    await c.get('c', 1000, 0, async () => 3);
    expect(c.size).toBe(2);
    expect((await c.get('b', 1000, 0, async () => 22)).cache).toBe('miss');
  });
});

describe('TokenBucket', () => {
  it('allows bursts then limits, then refills', () => {
    let t = 0;
    const b = new TokenBucket(2, 1, () => t);
    expect(b.tryTake()).toBe(0);
    expect(b.tryTake()).toBe(0);
    expect(b.tryTake()).toBeGreaterThan(0);
    t = 1000;
    expect(b.tryTake()).toBe(0);
  });
  it('rejects with rate_limited when the wait is too long', async () => {
    const b = new TokenBucket(1, 0.1, () => 0);
    await b.take(0);
    await expect(b.take(100)).rejects.toMatchObject({ code: 'rate_limited' });
  });
});

describe('CircuitBreaker', () => {
  it('opens after threshold, half-opens after cooldown, closes on success', () => {
    let t = 0;
    const cb = new CircuitBreaker(2, 1000, () => t);
    cb.failure();
    cb.guard();
    cb.failure();
    expect(() => cb.guard()).toThrowError(expect.objectContaining({ code: 'circuit_open' }));
    t = 1001;
    expect(cb.current).toBe('half_open');
    cb.guard();
    cb.success();
    expect(cb.current).toBe('closed');
  });
  it('lets only one probe through while half-open', () => {
    let t = 0;
    const cb = new CircuitBreaker(1, 1000, () => t);
    cb.failure();
    t = 1001;
    cb.guard();
    expect(() => cb.guard()).toThrowError(expect.objectContaining({ code: 'circuit_open' }));
    cb.success();
    cb.guard();
  });
  it('re-opens immediately on a half-open failure', () => {
    let t = 0;
    const cb = new CircuitBreaker(1, 1000, () => t);
    cb.failure();
    t = 1001;
    cb.failure();
    expect(cb.current).toBe('open');
  });
});

describe('backoffMs', () => {
  it('is bounded and jittered', () => {
    expect(backoffMs(0, 300, 5000, () => 0.5)).toBe(150);
    expect(backoffMs(10, 300, 5000, () => 0.999)).toBeLessThan(5000);
  });
});
