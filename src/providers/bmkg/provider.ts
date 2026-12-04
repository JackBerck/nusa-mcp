import type { CacheState } from '../../core/cache.js';
import { TtlCache } from '../../core/cache.js';
import { NusaError } from '../../core/errors.js';
import type { HttpClient } from '../../core/http.js';
import { TokenBucket } from '../../core/resilience.js';
import { SOURCE_CATALOG } from '../catalog.js';
import { ProviderRuntime, type Provider, type ProviderHealth } from '../types.js';
import {
  parseCap,
  parseForecast,
  parseNowcastRss,
  parseQuakes,
  type CapDetail,
  type Forecast,
  type NowcastItem,
  type Quake,
} from './parse.js';

export type QuakeKind = 'latest' | 'm5plus' | 'felt';

const QUAKE_PATH: Record<QuakeKind, string> = {
  latest: 'autogempa.json',
  m5plus: 'gempaterkini.json',
  felt: 'gempadirasakan.json',
};

/** TTLs follow real update cadence (see docs/DATA-SOURCES.md). staleMs = how long stale-if-error may serve. */
export const BMKG_TTL = {
  quake: { ttl: 2 * 60_000, stale: 60 * 60_000 },
  forecast: { ttl: 30 * 60_000, stale: 12 * 60 * 60_000 },
  nowcast: { ttl: 2 * 60_000, stale: 30 * 60_000 },
  cap: { ttl: 5 * 60_000, stale: 30 * 60_000 },
} as const;

export interface Fetched<T> {
  value: T;
  cache: CacheState;
  fetchedAt: Date;
  ageSeconds: number;
}

export class BmkgProvider implements Provider {
  readonly terms = SOURCE_CATALOG.bmkg;
  private readonly runtime: ProviderRuntime;
  private readonly cache = new TtlCache<unknown>({ maxEntries: 300 });
  // 60 req/min/IP is the documented limit; stay well under it.
  private readonly bucket = new TokenBucket(10, 0.5);

  constructor(
    private readonly http: HttpClient,
    private readonly enabled = true,
  ) {
    this.runtime = new ProviderRuntime(this.terms, enabled);
  }

  health(): ProviderHealth {
    return this.runtime.health();
  }

  private async call<T>(
    key: string,
    ttl: { ttl: number; stale: number },
    load: () => Promise<T>,
  ): Promise<Fetched<T>> {
    if (!this.enabled) {
      throw new NusaError('provider_disabled', 'The BMKG source is disabled by configuration.');
    }
    const res = await this.cache.get(key, ttl.ttl, ttl.stale, async () => {
      this.runtime.breaker.guard();
      await this.bucket.take();
      try {
        const v = await load();
        this.runtime.markSuccess();
        return v;
      } catch (err) {
        // A bad shape is a contract problem, not an outage; still count it for health.
        this.runtime.markFailure(err instanceof NusaError ? err.code : 'internal_error');
        throw err;
      }
    });
    return {
      value: res.value as T,
      cache: res.cache,
      fetchedAt: new Date(res.fetchedAt),
      ageSeconds: res.ageSeconds,
    };
  }

  earthquakes(kind: QuakeKind): Promise<Fetched<Quake[]>> {
    const url = `https://data.bmkg.go.id/DataMKG/TEWS/${QUAKE_PATH[kind]}`;
    return this.call(`eq:${kind}`, BMKG_TTL.quake, async () => {
      const r = await this.http.get(url, { accept: ['application/json', 'text/json'] });
      return parseQuakes(safeJson(r.body));
    });
  }

  forecast(adm4: string): Promise<Fetched<Forecast>> {
    if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(adm4)) {
      throw new NusaError('invalid_input', 'adm4 must be a village code like 33.01.01.2001.');
    }
    const url = `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${adm4}`;
    return this.call(`fc:${adm4}`, BMKG_TTL.forecast, async () => {
      const r = await this.http.get(url, { accept: ['application/json'] });
      return parseForecast(safeJson(r.body), adm4);
    });
  }

  nowcast(): Promise<Fetched<{ items: NowcastItem[]; builtAt?: string }>> {
    return this.call('nc:id', BMKG_TTL.nowcast, async () => {
      const r = await this.http.get('https://www.bmkg.go.id/alerts/nowcast/id', {
        accept: ['application/xml', 'text/xml', 'application/rss+xml'],
      });
      return parseNowcastRss(r.body);
    });
  }

  capDetail(item: NowcastItem): Promise<Fetched<CapDetail>> {
    // URL comes from a validated BMKG link pattern (see parseNowcastRss), never from user input.
    return this.call(`cap:${item.capId}`, BMKG_TTL.cap, async () => {
      const r = await this.http.get(item.capUrl, {
        accept: ['application/xml', 'text/xml'],
      });
      return parseCap(r.body);
    });
  }
}

function safeJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new NusaError('upstream_schema_changed', 'BMKG returned invalid JSON.');
  }
}
