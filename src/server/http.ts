import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createMcpHandler } from '@modelcontextprotocol/server';
import {
  hostHeaderValidation,
  localhostHostValidation,
  localhostOriginValidation,
  originValidation,
  toNodeHandler,
} from '@modelcontextprotocol/node';
import type { Config } from '../core/config.js';
import { newRequestId } from '../core/logger.js';
import { TokenBucket } from '../core/resilience.js';
import { regions } from '../domain/regions.js';
import { createServer as createMcpServer, type AppContext } from './create.js';

const MAX_BODY_BYTES = 1_000_000;
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export function isLoopback(host: string): boolean {
  return LOOPBACK.has(host.toLowerCase());
}

/** Throws a plain Error (no secrets) when the combination is unsafe. */
export function assertSafeHttpConfig(http: Config['http']): void {
  if (isLoopback(http.host)) return;
  if (!http.apiKey) {
    throw new Error(
      'Refusing to bind a non-loopback address without NUSA_HTTP_API_KEY (at least 16 characters).',
    );
  }
  if (http.allowedHosts.length === 0) {
    throw new Error(
      'Non-loopback binding needs NUSA_HTTP_ALLOWED_HOSTS (the Host names clients will use) to prevent DNS rebinding.',
    );
  }
}

const digest = (s: string) => createHash('sha256').update(s).digest();

function bearerOk(req: IncomingMessage, key: string): boolean {
  const h = req.headers.authorization;
  if (!h || !/^Bearer\s+\S+$/i.test(h)) return false;
  const token = h.replace(/^Bearer\s+/i, '');
  return timingSafeEqual(digest(token), digest(key)); // equal-length digests, constant time
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extra,
  });
  res.end(text);
}

export interface RunningHttp {
  server: Server;
  port: number;
  close(): Promise<void>;
}

/**
 * Stateless Streamable HTTP endpoint at POST /mcp plus /healthz and /readyz.
 * Order of checks: Host, Origin, route, auth (with its own failure limiter), rate limit, body size, then the MCP handler.
 */
export async function startHttp(ctx: AppContext): Promise<RunningHttp> {
  const cfg = ctx.config.http;
  assertSafeHttpConfig(cfg);

  const handler = createMcpHandler(() => createMcpServer(ctx), { responseMode: 'json' });
  const nodeHandler = toNodeHandler(handler);
  const loopback = isLoopback(cfg.host);
  // Loopback names are always accepted so container health checks work; they cannot be used for
  // rebinding because the attacker's own domain would arrive in the Host header, not "localhost".
  const validateHost =
    loopback && cfg.allowedHosts.length === 0
      ? localhostHostValidation()
      : hostHeaderValidation([
          ...new Set([...cfg.allowedHosts, 'localhost', '127.0.0.1', '[::1]']),
        ]);
  const validateOrigin =
    cfg.allowedOrigins.length === 0 && loopback
      ? localhostOriginValidation()
      : originValidation(cfg.allowedOrigins);

  // Separate buckets: failed auth must not drain the quota of authenticated callers.
  const makeLimiter = (perMin: number) => {
    const buckets = new Map<string, TokenBucket>();
    return (ip: string): boolean => {
      if (buckets.size > 5000) {
        // Bound memory by dropping the oldest entries, not by resetting everyone's limit.
        for (const k of [...buckets.keys()].slice(0, 2500)) buckets.delete(k);
      }
      let b = buckets.get(ip);
      if (!b) {
        b = new TokenBucket(perMin, perMin / 60);
        buckets.set(ip, b);
      }
      return b.tryTake() > 0;
    };
  };
  const limited = makeLimiter(cfg.ratePerMin);
  const authFailLimited = makeLimiter(Math.min(cfg.ratePerMin, 30));

  const server = createServer((req, res) => {
    const requestId = newRequestId();
    const log = ctx.log.child({ requestId });
    const started = Date.now();
    res.on('finish', () => {
      log.info('http', {
        method: req.method,
        path: (req.url ?? '').split('?')[0],
        status: res.statusCode,
        ms: Date.now() - started,
      });
    });
    try {
      if (!validateHost(req, res) || !validateOrigin(req, res)) return; // they respond with 403
      const path = (req.url ?? '').split('?')[0];
      if (path === '/healthz') return send(res, 200, { status: 'ok' });
      if (path === '/readyz') {
        try {
          regions(); // dataset must load
          return send(res, 200, { status: 'ready' });
        } catch {
          return send(res, 503, { status: 'not_ready' });
        }
      }
      if (path !== '/mcp') return send(res, 404, { error: 'not_found' });
      if (req.method !== 'POST')
        return send(res, 405, { error: 'method_not_allowed' }, { allow: 'POST' });
      const ip = req.socket.remoteAddress ?? 'unknown';
      if (cfg.apiKey && !bearerOk(req, cfg.apiKey)) {
        if (authFailLimited(ip)) {
          return send(res, 429, { error: 'rate_limited' }, { 'retry-after': '10' });
        }
        return send(res, 401, { error: 'unauthorized' }, { 'www-authenticate': 'Bearer' });
      }
      if (limited(ip)) {
        return send(res, 429, { error: 'rate_limited' }, { 'retry-after': '10' });
      }
      const len = Number(req.headers['content-length']);
      if (!Number.isFinite(len)) return send(res, 411, { error: 'length_required' });
      if (len > MAX_BODY_BYTES) return send(res, 413, { error: 'payload_too_large' });
      void nodeHandler(req, res);
    } catch {
      if (!res.headersSent) send(res, 500, { error: 'internal_error' });
    }
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 1000;

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(cfg.port, cfg.host, () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
  return {
    server,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
