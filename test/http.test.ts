import { describe, expect, it } from 'vitest';
import { HttpClient, type FetchLike } from '../src/core/http.js';

const mk = (impl: FetchLike, over: Partial<ConstructorParameters<typeof HttpClient>[0]> = {}) =>
  new HttpClient({
    allowedHosts: new Set(['data.bmkg.go.id']),
    userAgent: 'test',
    timeoutMs: 1000,
    maxBytes: 1000,
    fetchImpl: impl,
    sleep: async () => undefined,
    rand: () => 0,
    ...over,
  });
const json = (body: string, init: ResponseInit = {}) =>
  new Response(body, { status: 200, headers: { 'content-type': 'application/json' }, ...init });

describe('HttpClient', () => {
  it('fetches allowed https hosts', async () => {
    const c = mk(async () => json('{"a":1}'));
    const r = await c.get('https://data.bmkg.go.id/x.json', { accept: ['application/json'] });
    expect(r.body).toBe('{"a":1}');
  });
  it('blocks hosts that are not allowlisted, http, and credentials', async () => {
    const c = mk(async () => json('{}'));
    for (const u of [
      'https://evil.example/x',
      'http://data.bmkg.go.id/x',
      'https://u:p@data.bmkg.go.id/x',
      'https://data.bmkg.go.id.evil.example/x',
    ]) {
      await expect(c.get(u, { accept: ['application/json'] })).rejects.toMatchObject({
        code: 'host_not_allowed',
      });
    }
  });
  it('does not follow redirects to non-allowlisted hosts', async () => {
    let calls = 0;
    const c = mk(async () => {
      calls++;
      return new Response(null, { status: 302, headers: { location: 'https://evil.example/' } });
    });
    await expect(
      c.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'host_not_allowed',
    });
    expect(calls).toBe(1);
  });
  it('follows redirects inside the allowlist', async () => {
    let n = 0;
    const c = mk(async () =>
      n++ === 0
        ? new Response(null, { status: 301, headers: { location: '/y.json' } })
        : json('{"ok":true}'),
    );
    const r = await c.get('https://data.bmkg.go.id/x', { accept: ['application/json'] });
    expect(r.body).toContain('ok');
  });
  it('retries 503 then succeeds, but never more than maxRetries', async () => {
    let n = 0;
    const c = mk(async () => (n++ < 2 ? new Response('', { status: 503 }) : json('{}')));
    await expect(
      c.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).resolves.toBeTruthy();
    expect(n).toBe(3);
    n = -10;
    const bad = mk(async () => {
      n++;
      return new Response('', { status: 503 });
    });
    await expect(
      bad.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'upstream_unavailable',
    });
    expect(n).toBe(-7);
  });
  it('maps 429 to rate_limited with retry-after and 404 to not_found without retry', async () => {
    const c = mk(async () => new Response('', { status: 429, headers: { 'retry-after': '7' } }), {
      maxRetries: 0,
    });
    await expect(
      c.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'rate_limited',
      retryAfterSeconds: 7,
    });
    let n = 0;
    const nf = mk(async () => {
      n++;
      return new Response('', { status: 404 });
    });
    await expect(
      nf.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(n).toBe(1);
  });
  it('rejects unexpected content types as schema change', async () => {
    const c = mk(async () => new Response('<html/>', { headers: { 'content-type': 'text/html' } }));
    await expect(
      c.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'upstream_schema_changed',
    });
  });
  it('enforces the size cap on declared and streamed bodies', async () => {
    const big = 'x'.repeat(2000);
    const c1 = mk(async () =>
      json(big, { headers: { 'content-type': 'application/json', 'content-length': '2000' } }),
    );
    await expect(
      c1.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'response_too_large',
    });
    const c2 = mk(async () => json(big));
    await expect(
      c2.get('https://data.bmkg.go.id/x', { accept: ['application/json'] }),
    ).rejects.toMatchObject({
      code: 'response_too_large',
    });
  });
  it('maps network failures to upstream_unavailable without leaking details', async () => {
    const c = mk(
      async () => {
        throw new Error('ECONNRESET secret-internal-detail');
      },
      { maxRetries: 0 },
    );
    const err = await c
      .get('https://data.bmkg.go.id/x', { accept: ['application/json'] })
      .catch((e) => e);
    expect(err.code).toBe('upstream_unavailable');
    expect(err.message).not.toContain('secret-internal-detail');
  });
});
