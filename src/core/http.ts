import { NusaError } from './errors.js';
import { backoffMs } from './resilience.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpClientOptions {
  /** Fixed allowlist of upstream hostnames. Nothing else is ever contacted. */
  allowedHosts: ReadonlySet<string>;
  userAgent: string;
  timeoutMs: number;
  maxBytes: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  rand?: () => number;
  maxRetries?: number;
}

export interface GetOptions {
  /** Accepted content-type prefixes (lowercase), e.g. ['application/json']. */
  accept: string[];
  headers?: Record<string, string>;
  retries?: number;
  /** Statuses returned to the caller instead of thrown (e.g. 401 with a JSON error body). */
  tolerate?: number[];
}

export interface HttpResponse {
  status: number;
  contentType: string;
  body: string;
  headers: Headers;
}

const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_REDIRECTS = 3;

/** GET-only client: allowlist, timeouts, size caps, content-type checks, safe retries. */
export class HttpClient {
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly rand: () => number;

  constructor(private readonly opts: HttpClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? ((i, init) => fetch(i, init));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.rand = opts.rand ?? Math.random;
  }

  private assertAllowed(url: URL): void {
    if (url.protocol !== 'https:') {
      throw new NusaError('host_not_allowed', 'Only https upstream URLs are allowed.');
    }
    if (url.username || url.password) {
      throw new NusaError('host_not_allowed', 'Credentials in URLs are not allowed.');
    }
    if (!this.opts.allowedHosts.has(url.hostname.toLowerCase())) {
      throw new NusaError('host_not_allowed', 'Upstream host is not on the allowlist.');
    }
  }

  async get(rawUrl: string, options: GetOptions): Promise<HttpResponse> {
    const maxRetries = options.retries ?? this.opts.maxRetries ?? 2;
    let lastErr: NusaError | undefined;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.once(rawUrl, options);
      } catch (err) {
        if (!(err instanceof NusaError)) throw err;
        lastErr = err;
        const retryable = err.code === 'upstream_unavailable' || err.code === 'rate_limited';
        if (!retryable || attempt === maxRetries) break;
        const hinted = err.retryAfterSeconds ? Math.min(err.retryAfterSeconds, 10) * 1000 : 0;
        await this.sleep(Math.max(hinted, backoffMs(attempt, 300, 5000, this.rand)));
      }
    }
    throw lastErr ?? new NusaError('upstream_unavailable', 'Upstream request failed.');
  }

  private async once(rawUrl: string, options: GetOptions): Promise<HttpResponse> {
    let url = new URL(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      this.assertAllowed(url);
      let res: Response;
      try {
        res = await this.fetchImpl(url.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(this.opts.timeoutMs),
          headers: { 'user-agent': this.opts.userAgent, ...options.headers },
        });
      } catch {
        throw new NusaError('upstream_unavailable', 'Could not reach the upstream source.');
      }
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new NusaError('upstream_unavailable', 'Upstream redirect without target.');
        url = new URL(loc, url); // re-checked against the allowlist on the next loop
        continue;
      }
      if (options.tolerate?.includes(res.status)) {
        const ct = (res.headers.get('content-type') ?? '').toLowerCase();
        return {
          status: res.status,
          contentType: ct,
          body: await this.readCapped(res),
          headers: res.headers,
        };
      }
      if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after'));
        throw new NusaError('rate_limited', 'Upstream rate limit reached.', {
          retryAfterSeconds: Number.isFinite(ra) && ra > 0 ? ra : undefined,
        });
      }
      if (RETRY_STATUS.has(res.status)) {
        throw new NusaError('upstream_unavailable', `Upstream returned HTTP ${res.status}.`);
      }
      if (res.status === 404) throw new NusaError('not_found', 'Upstream has no such resource.');
      if (res.status === 401 || res.status === 403) {
        throw new NusaError(
          'upstream_unavailable',
          `Upstream refused access (HTTP ${res.status}).`,
        );
      }
      if (res.status < 200 || res.status >= 300) {
        throw new NusaError('upstream_unavailable', `Unexpected upstream status ${res.status}.`);
      }
      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!options.accept.some((a) => contentType.startsWith(a))) {
        throw new NusaError(
          'upstream_schema_changed',
          'Upstream returned an unexpected content type.',
        );
      }
      const body = await this.readCapped(res);
      return { status: res.status, contentType, body, headers: res.headers };
    }
    throw new NusaError('upstream_unavailable', 'Too many upstream redirects.');
  }

  private async readCapped(res: Response): Promise<string> {
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > this.opts.maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new NusaError('response_too_large', 'Upstream response exceeds the size limit.');
    }
    if (!res.body) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > this.opts.maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new NusaError('response_too_large', 'Upstream response exceeds the size limit.');
      }
      chunks.push(value);
    }
    return new TextDecoder('utf-8').decode(Buffer.concat(chunks));
  }
}
