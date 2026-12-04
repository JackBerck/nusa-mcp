import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpClient, type FetchLike } from '../../src/core/http.js';
import { Logger } from '../../src/core/logger.js';
import { ALL_UPSTREAM_HOSTS } from '../../src/providers/catalog.js';
import { BmkgProvider } from '../../src/providers/bmkg/provider.js';
import type { ToolDef } from '../../src/tools/define.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const fixture = (name: string): string =>
  readFileSync(path.join(root, 'fixtures', 'bmkg', name), 'utf8');

export const silent = new Logger('silent');

export interface FakeRoute {
  match: (url: string) => boolean;
  respond: () => Response;
}

export function jsonRes(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
}
export function xmlRes(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/xml' } });
}

/** Offline fetch that serves saved fixtures. Counts calls per URL. */
export function fixtureFetch(overrides: Record<string, () => Response> = {}) {
  const calls: string[] = [];
  const impl: FetchLike = async (url) => {
    calls.push(url);
    for (const [k, v] of Object.entries(overrides)) if (url.includes(k)) return v();
    if (url.endsWith('/autogempa.json')) return jsonRes(fixture('autogempa.json'));
    if (url.endsWith('/gempaterkini.json')) return jsonRes(fixture('gempaterkini.json'));
    if (url.endsWith('/gempadirasakan.json')) return jsonRes(fixture('gempadirasakan.json'));
    if (url.includes('prakiraan-cuaca?adm4=33.01.01.2001'))
      return jsonRes(fixture('prakiraan-cuaca-33.01.01.2001.json'));
    if (url.endsWith('/alerts/nowcast/id')) return xmlRes(fixture('nowcast-rss-id.xml'));
    if (url.includes('_alert.xml')) return xmlRes(fixture('nowcast-cap-sample.xml'));
    return new Response('', { status: 404 });
  };
  return { impl, calls };
}

export function makeBmkg(fetchImpl: FetchLike, enabled = true) {
  const http = new HttpClient({
    allowedHosts: ALL_UPSTREAM_HOSTS,
    userAgent: 'test',
    timeoutMs: 2000,
    maxBytes: 5_000_000,
    fetchImpl,
    sleep: async () => undefined,
    rand: () => 0,
    maxRetries: 0,
  });
  return new BmkgProvider(http, enabled);
}

export async function run(tool: ToolDef, args: unknown) {
  const res = await tool.exec(args, silent);
  if (!res.isError) {
    const parsed = tool.outputSchema.safeParse(res.structuredContent);
    if (!parsed.success)
      throw new Error(`output schema mismatch for ${tool.name}: ${parsed.error.message}`);
  }
  return res;
}
