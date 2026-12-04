import { TtlCache } from '../../core/cache.js';
import { NusaError } from '../../core/errors.js';
import type { HttpClient } from '../../core/http.js';
import { TokenBucket } from '../../core/resilience.js';
import type { Fetched } from '../bmkg/provider.js';
import { SOURCE_CATALOG } from '../catalog.js';
import { ProviderRuntime, type Provider, type ProviderHealth } from '../types.js';
import {
  contentRow,
  indicatorItem,
  parseData,
  parseListing,
  periodItem,
  variableItem,
  type ContentRow,
  type DataResult,
  type Indicator,
  type Listing,
  type Period,
  type Variable,
} from './parse.js';

export const BPS_REGISTRATION_HINT =
  'Register for a free key at https://webapi.bps.go.id/developer/ and set it in the BPS_API_KEY environment variable of the MCP server. Never paste the key into chat.';

const HOUR = 3_600_000;
export const BPS_TTL = {
  indicators: { ttl: 6 * HOUR, stale: 7 * 24 * HOUR },
  variables: { ttl: 24 * HOUR, stale: 7 * 24 * HOUR },
  periods: { ttl: 24 * HOUR, stale: 7 * 24 * HOUR },
  data: { ttl: 24 * HOUR, stale: 7 * 24 * HOUR },
  search: { ttl: 1 * HOUR, stale: 24 * HOUR },
} as const;

export type SearchModel =
  'tablestatistic' | 'publication' | 'pressrelease' | 'news' | 'infographic';

export interface ListQuery {
  domain: string;
  page: number;
  lang: 'ind' | 'eng';
}

export class BpsProvider implements Provider {
  readonly terms = SOURCE_CATALOG.bps;
  private readonly runtime: ProviderRuntime;
  private readonly cache = new TtlCache<unknown>({ maxEntries: 200 });
  // BPS publishes no limit. Stay far below the unverified "about 2 req/s" folklore.

  /**
   * @param apiKey secret from BPS_API_KEY. Only ever placed in the request path, never logged or returned.
   */
  constructor(
    private readonly http: HttpClient,
    private readonly apiKey: string | undefined,
    private readonly enabled = true,
    private readonly bucket = new TokenBucket(3, 1),
  ) {
    this.runtime = new ProviderRuntime(this.terms, enabled);
  }

  get hasKey(): boolean {
    return !!this.apiKey;
  }

  keyStatus(): 'configured' | 'missing' {
    return this.apiKey ? 'configured' : 'missing';
  }

  health(): ProviderHealth {
    return this.runtime.health();
  }

  private requireKey(): string {
    if (!this.enabled) {
      throw new NusaError('provider_disabled', 'The BPS source is disabled by configuration.');
    }
    if (!this.apiKey) {
      throw new NusaError(
        'requires_api_key',
        `BPS tools need an API key. ${BPS_REGISTRATION_HINT}`,
      );
    }
    return this.apiKey;
  }

  private async call<T>(
    cacheKey: string,
    ttl: { ttl: number; stale: number },
    pathAndQuery: (key: string) => string,
    parse: (json: unknown) => T,
  ): Promise<Fetched<T>> {
    const key = this.requireKey();
    const res = await this.cache.get(cacheKey, ttl.ttl, ttl.stale, async () => {
      this.runtime.breaker.guard();
      await this.bucket.take();
      try {
        const r = await this.http.get(`https://webapi.bps.go.id${pathAndQuery(key)}`, {
          accept: ['application/json', 'text/json'],
          tolerate: [400, 401, 403],
        });
        if (r.status === 401 || r.status === 403) {
          throw new NusaError(
            'requires_api_key',
            `BPS rejected the API key. Check BPS_API_KEY or its approval status. ${BPS_REGISTRATION_HINT}`,
          );
        }
        if (r.status === 400)
          throw new NusaError('invalid_input', 'BPS rejected the request parameters.');
        let json: unknown;
        try {
          json = JSON.parse(r.body);
        } catch {
          throw new NusaError('upstream_schema_changed', 'BPS returned invalid JSON.');
        }
        const v = parse(json);
        this.runtime.markSuccess();
        return v;
      } catch (err) {
        // A missing/invalid key is a user configuration issue, not an upstream outage.
        if (!(
          err instanceof NusaError &&
          (err.code === 'requires_api_key' || err.code === 'invalid_input')
        )) {
          this.runtime.markFailure(err instanceof NusaError ? err.code : 'internal_error');
        }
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

  private static assertDomain(domain: string): void {
    if (!/^\d{4}$/.test(domain))
      throw new NusaError('invalid_input', 'BPS domain must be 4 digits, e.g. 0000 or 3300.');
  }

  indicators(q: ListQuery): Promise<Fetched<Listing<Indicator>>> {
    BpsProvider.assertDomain(q.domain);
    return this.call(
      `ind:${q.domain}:${q.lang}:${q.page}`,
      BPS_TTL.indicators,
      (k) =>
        `/v1/api/list/model/indicators/domain/${q.domain}/key/${k}?lang=${q.lang}&page=${q.page}`,
      (j) => parseListing(j, indicatorItem, 'indicators'),
    );
  }

  variables(q: ListQuery & { subject?: number }): Promise<Fetched<Listing<Variable>>> {
    BpsProvider.assertDomain(q.domain);
    const subject = q.subject !== undefined ? `&subject=${Math.trunc(q.subject)}` : '';
    return this.call(
      `var:${q.domain}:${q.lang}:${q.page}:${q.subject ?? ''}`,
      BPS_TTL.variables,
      (k) =>
        `/v1/api/list/model/var/domain/${q.domain}/key/${k}?lang=${q.lang}&page=${q.page}${subject}`,
      (j) => parseListing(j, variableItem, 'variables'),
    );
  }

  periods(q: {
    domain: string;
    variableId: number;
    lang: 'ind' | 'eng';
  }): Promise<Fetched<Listing<Period>>> {
    BpsProvider.assertDomain(q.domain);
    const id = Math.trunc(q.variableId);
    return this.call(
      `th:${q.domain}:${id}:${q.lang}`,
      BPS_TTL.periods,
      (k) => `/v1/api/list/model/th/domain/${q.domain}/key/${k}?lang=${q.lang}&var=${id}`,
      (j) => parseListing(j, periodItem, 'periods'),
    );
  }

  data(q: {
    domain: string;
    variableId: number;
    periodIds: number[];
    lang: 'ind' | 'eng';
    vervar?: number;
    turvar?: number;
  }): Promise<Fetched<DataResult>> {
    BpsProvider.assertDomain(q.domain);
    const id = Math.trunc(q.variableId);
    const th = q.periodIds.map((p) => Math.trunc(p)).join(';');
    if (!/^\d+(;\d+)*$/.test(th)) throw new NusaError('invalid_input', 'Invalid period id list.');
    const extra =
      (q.vervar !== undefined ? `&vervar=${Math.trunc(q.vervar)}` : '') +
      (q.turvar !== undefined ? `&turvar=${Math.trunc(q.turvar)}` : '');
    return this.call(
      `data:${q.domain}:${id}:${th}:${q.lang}:${q.vervar ?? ''}:${q.turvar ?? ''}`,
      BPS_TTL.data,
      (k) =>
        `/v1/api/list/model/data/domain/${q.domain}/var/${id}/th/${th}/key/${k}?lang=${q.lang}${extra}`,
      parseData,
    );
  }

  search(q: {
    domain: string;
    model: SearchModel;
    keyword: string;
    page: number;
    lang: 'ind' | 'eng';
  }): Promise<Fetched<Listing<ContentRow>>> {
    BpsProvider.assertDomain(q.domain);
    const kw = encodeURIComponent(q.keyword.trim().split(/\s+/).join('+')).replace(/%2B/g, '+');
    return this.call(
      `srch:${q.domain}:${q.model}:${kw}:${q.page}:${q.lang}`,
      BPS_TTL.search,
      (k) =>
        `/v1/searching/content/domain/${q.domain}/model/${q.model}/key/${k}?page=${q.page}&lang=${q.lang}&keyword=${kw}`,
      (j) => parseListing(j, contentRow, 'search'),
    );
  }
}
