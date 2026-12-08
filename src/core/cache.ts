import { NusaError, type ErrorCode } from './errors.js';
import type { Clock } from './resilience.js';

/** Caller mistakes and config problems must never be masked by old data. */
const NO_STALE: ReadonlySet<ErrorCode> = new Set([
  'invalid_input',
  'requires_api_key',
  'provider_disabled',
  'host_not_allowed',
]);

export type CacheState = 'hit' | 'miss' | 'stale';

export interface CacheResult<T> {
  value: T;
  cache: CacheState;
  /** Epoch ms when the value was fetched upstream. */
  fetchedAt: number;
  ageSeconds: number;
}

interface Entry<T> {
  value: T;
  fetchedAt: number;
  freshUntil: number;
  staleUntil: number;
}

export interface CacheOptions {
  maxEntries?: number;
  now?: Clock;
}

/**
 * In-process LRU with per-call TTLs, single-flight loading, and stale-if-error:
 * when the loader fails and an expired entry is still within `staleMs`, that
 * entry is returned flagged `stale` instead of failing.
 */
export class TtlCache<T> {
  private readonly map = new Map<string, Entry<T>>();
  private readonly inflight = new Map<string, Promise<Entry<T>>>();
  private readonly max: number;
  private readonly now: Clock;

  constructor(opts: CacheOptions = {}) {
    this.max = opts.maxEntries ?? 500;
    this.now = opts.now ?? Date.now;
  }

  get size(): number {
    return this.map.size;
  }

  async get(
    key: string,
    ttlMs: number,
    staleMs: number,
    load: () => Promise<T>,
  ): Promise<CacheResult<T>> {
    const t = this.now();
    const existing = this.map.get(key);
    if (existing && t < existing.freshUntil) {
      this.touch(key, existing);
      return this.result(existing, 'hit', t);
    }
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = (async () => {
        const value = await load();
        const at = this.now();
        const entry: Entry<T> = {
          value,
          fetchedAt: at,
          freshUntil: at + ttlMs,
          staleUntil: at + ttlMs + staleMs,
        };
        this.set(key, entry);
        return entry;
      })().finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    try {
      const entry = await pending;
      return this.result(entry, 'miss', this.now());
    } catch (err) {
      if (err instanceof NusaError && NO_STALE.has(err.code)) throw err;
      const old = this.map.get(key);
      if (old && this.now() < old.staleUntil) {
        return this.result(old, 'stale', this.now());
      }
      throw err;
    }
  }

  private result(e: Entry<T>, cache: CacheState, t: number): CacheResult<T> {
    return {
      value: e.value,
      cache,
      fetchedAt: e.fetchedAt,
      ageSeconds: Math.max(0, Math.round((t - e.fetchedAt) / 1000)),
    };
  }

  private touch(key: string, e: Entry<T>): void {
    this.map.delete(key);
    this.map.set(key, e);
  }

  private set(key: string, e: Entry<T>): void {
    this.map.delete(key);
    this.map.set(key, e);
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }
}
