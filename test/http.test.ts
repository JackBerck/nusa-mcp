import http from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { loadConfig } from '../src/core/config.js';
import { Logger } from '../src/core/logger.js';
import { buildApp } from '../src/server/app.js';
import { assertSafeHttpConfig, startHttp, type RunningHttp } from '../src/server/http.js';

const KEY = 'a-long-test-key-0123456789';
const running: RunningHttp[] = [];
afterAll(async () => {
  await Promise.all(running.map((r) => r.close()));
});

async function boot(env: Record<string, string> = {}) {
  const config = loadConfig({ NUSA_HTTP_PORT: '0', NUSA_LOG_LEVEL: 'silent', ...env });
  const r = await startHttp(buildApp(config, new Logger('silent')));
  running.push(r);
  return r;
}

function raw(
  port: number,
  opts: { method?: string; path?: string; headers?: Record<string, string>; body?: string },
): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: opts.method ?? 'GET',
        path: opts.path ?? '/',
        headers: opts.headers,
      },
      (res) => {
        let b = '';
        res.on('data', (d) => (b += d));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: b, headers: res.headers }),
        );
      },
    );
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

const initBody = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });

describe('HTTP transport defaults and hardening', () => {
  it('binds to 127.0.0.1 by default and serves health and readiness', async () => {
    const r = await boot();
    const addr = r.server.address() as { address: string };
    expect(addr.address).toBe('127.0.0.1');
    expect((await raw(r.port, { path: '/healthz' })).status).toBe(200);
    const ready = await raw(r.port, { path: '/readyz' });
    expect(ready.status).toBe(200);
    expect(ready.headers['x-content-type-options']).toBe('nosniff');
    expect(ready.headers['cache-control']).toBe('no-store');
  });

  it('a real MCP client can list tools and call one over Streamable HTTP', async () => {
    const r = await boot();
    const client = new Client({ name: 'http-test', version: '0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${r.port}/mcp`)),
    );
    const { tools } = await client.listTools();
    expect(tools.length).toBe(10);
    const res = await client.callTool({
      name: 'nusa_region_search',
      arguments: { query: 'Jogja', limit: 1 },
    });
    expect(
      (res.structuredContent as { data: { candidates: { code: string }[] } }).data.candidates[0]
        ?.code,
    ).toBe('34');
    await client.close();
  });

  it('rejects a spoofed Host header (DNS rebinding) and a foreign Origin with 403', async () => {
    const r = await boot();
    const base = { 'content-type': 'application/json', 'content-length': String(initBody.length) };
    const badHost = await raw(r.port, {
      method: 'POST',
      path: '/mcp',
      body: initBody,
      headers: { ...base, host: 'evil.example' },
    });
    expect(badHost.status).toBe(403);
    const badOrigin = await raw(r.port, {
      method: 'POST',
      path: '/mcp',
      body: initBody,
      headers: { ...base, origin: 'https://evil.example' },
    });
    expect(badOrigin.status).toBe(403);
    const health = await raw(r.port, { path: '/healthz', headers: { host: 'evil.example' } });
    expect(health.status).toBe(403);
  });

  it('only POST /mcp is an MCP endpoint (no GET stream, no SSE), unknown paths 404', async () => {
    const r = await boot();
    expect((await raw(r.port, { path: '/mcp' })).status).toBe(405);
    expect((await raw(r.port, { method: 'DELETE', path: '/mcp' })).status).toBe(405);
    expect((await raw(r.port, { path: '/sse' })).status).toBe(404);
    expect((await raw(r.port, { path: '/' })).status).toBe(404);
  });

  it('enforces body limits: length required and 1 MB cap', async () => {
    const r = await boot();
    const noLen = await raw(r.port, {
      method: 'POST',
      path: '/mcp',
      headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' },
      body: initBody,
    });
    expect(noLen.status).toBe(411);
    const big = await raw(r.port, {
      method: 'POST',
      path: '/mcp',
      headers: { 'content-type': 'application/json', 'content-length': '5000000' },
    });
    expect(big.status).toBe(413);
  });

  it('requires a bearer token when NUSA_HTTP_API_KEY is set, with constant-time comparison', async () => {
    const r = await boot({ NUSA_HTTP_API_KEY: KEY });
    const h = { 'content-type': 'application/json', 'content-length': String(initBody.length) };
    expect(
      (await raw(r.port, { method: 'POST', path: '/mcp', body: initBody, headers: h })).status,
    ).toBe(401);
    const bad = await raw(r.port, {
      method: 'POST',
      path: '/mcp',
      body: initBody,
      headers: { ...h, authorization: 'Bearer nope' },
    });
    expect(bad.status).toBe(401);
    expect(bad.headers['www-authenticate']).toBe('Bearer');
    expect(bad.body).not.toContain(KEY);
    const client = new Client({ name: 'auth', version: '0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${r.port}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${KEY}` } },
      }),
    );
    expect((await client.listTools()).tools.length).toBe(10);
    await client.close();
    // health stays open for orchestrators
    expect((await raw(r.port, { path: '/healthz' })).status).toBe(200);
  });

  it('rate limits per client address', async () => {
    const r = await boot({ NUSA_HTTP_RATE_PER_MIN: '3' });
    const h = { 'content-type': 'application/json', 'content-length': String(initBody.length) };
    const codes: number[] = [];
    for (let i = 0; i < 6; i++)
      codes.push(
        (await raw(r.port, { method: 'POST', path: '/mcp', body: initBody, headers: h })).status,
      );
    expect(codes).toContain(429);
  });
});

describe('auth failures do not drain the caller quota', () => {
  it('keeps serving the right key after many bad attempts', async () => {
    const r = await boot({ NUSA_HTTP_API_KEY: KEY, NUSA_HTTP_RATE_PER_MIN: '5' });
    const h = { 'content-type': 'application/json', 'content-length': String(initBody.length) };
    for (let i = 0; i < 20; i++)
      await raw(r.port, {
        method: 'POST',
        path: '/mcp',
        body: initBody,
        headers: { ...h, authorization: 'Bearer wrong' },
      });
    const ok = await raw(r.port, {
      method: 'POST',
      path: '/mcp',
      body: initBody,
      headers: {
        ...h,
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${KEY}`,
      },
    });
    expect(ok.status).toBe(200);
  });
});

describe('unsafe configurations are refused at startup', () => {
  const cfg = (env: Record<string, string>) =>
    loadConfig({ NUSA_LOG_LEVEL: 'silent', ...env }).http;
  it('non-loopback bind needs an API key and allowed hosts', () => {
    expect(() => assertSafeHttpConfig(cfg({ NUSA_HTTP_HOST: '0.0.0.0' }))).toThrow(
      /NUSA_HTTP_API_KEY/,
    );
    expect(() =>
      assertSafeHttpConfig(cfg({ NUSA_HTTP_HOST: '0.0.0.0', NUSA_HTTP_API_KEY: KEY })),
    ).toThrow(/ALLOWED_HOSTS/);
    expect(() =>
      assertSafeHttpConfig(
        cfg({
          NUSA_HTTP_HOST: '0.0.0.0',
          NUSA_HTTP_API_KEY: KEY,
          NUSA_HTTP_ALLOWED_HOSTS: 'mcp.example.org',
        }),
      ),
    ).not.toThrow();
    expect(() => assertSafeHttpConfig(cfg({}))).not.toThrow();
  });
  it('rejects short API keys', () => {
    expect(() => loadConfig({ NUSA_HTTP_API_KEY: 'short' })).toThrow(/NUSA_HTTP_API_KEY/);
  });
  it('non-loopback deployment accepts its configured host only', async () => {
    const r = await boot({
      NUSA_HTTP_HOST: '127.0.0.1',
      NUSA_HTTP_ALLOWED_HOSTS: 'mcp.example.org',
    });
    expect(
      (await raw(r.port, { path: '/healthz', headers: { host: 'mcp.example.org' } })).status,
    ).toBe(200);
    expect(
      (await raw(r.port, { path: '/healthz', headers: { host: 'other.example.org' } })).status,
    ).toBe(403);
  });
});
