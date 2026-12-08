import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TokenBucket } from '../src/core/resilience.js';
import { HttpClient, type FetchLike } from '../src/core/http.js';
import { Logger } from '../src/core/logger.js';
import { parseData } from '../src/providers/bps/parse.js';
import { BpsProvider } from '../src/providers/bps/provider.js';
import { ALL_UPSTREAM_HOSTS } from '../src/providers/catalog.js';
import { bpsTools } from '../src/tools/bps.js';
import { sourcesTool } from '../src/tools/sources.js';
import type { ToolDef } from '../src/tools/define.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fx = (n: string) => readFileSync(path.join(root, 'fixtures', 'bps', 'synthetic', n), 'utf8');
const json = (b: string, status = 200) =>
  new Response(b, { status, headers: { 'content-type': 'application/json' } });
const SECRET = 'SECRETKEY-do-not-leak-123';

function setup(opts: { key?: string | undefined; routes?: Record<string, () => Response> } = {}) {
  const calls: string[] = [];
  const lines: string[] = [];
  const impl: FetchLike = async (url) => {
    calls.push(url);
    for (const [k, v] of Object.entries(opts.routes ?? {})) if (url.includes(k)) return v();
    if (url.includes('/indicators/domain/0000') && url.includes('page=1'))
      return json(fx('indicators-page1.json'));
    if (url.includes('/indicators/domain/0000') && url.includes('page=2'))
      return json(fx('indicators-page2.json'));
    if (url.includes('/model/var/domain/0000')) return json(fx('variables-page1.json'));
    if (url.includes('/model/th/domain/0000') && url.includes('var=145'))
      return json(fx('periods-145.json'));
    if (url.includes('/model/data/domain/0000/var/145/th/101'))
      return json(fx('data-145-th101.json'));
    if (url.includes('/searching/content/domain/0000/model/publication'))
      return json(fx('search-publication.json'));
    return json(fx('not-available.json'), 404);
  };
  const http = new HttpClient({
    allowedHosts: ALL_UPSTREAM_HOSTS,
    userAgent: 'test',
    timeoutMs: 2000,
    maxBytes: 1_000_000,
    fetchImpl: impl,
    sleep: async () => undefined,
    rand: () => 0,
    maxRetries: 0,
  });
  const key = 'key' in opts ? opts.key : SECRET;
  const bps = new BpsProvider(http, key, true, new TokenBucket(1000, 1000));
  const log = new Logger('debug', {}, (l) => lines.push(l));
  const [search, get] = bpsTools(bps);
  const run = async (t: ToolDef, args: unknown) => {
    const r = await t.exec(args, log);
    if (!r.isError) {
      const ok = t.outputSchema.safeParse(r.structuredContent);
      if (!ok.success) throw new Error(`schema mismatch ${t.name}: ${ok.error.message}`);
    }
    return r;
  };
  return { bps, search: search!, get: get!, calls, lines, run };
}

describe('BPS without an API key', () => {
  it('returns requires_api_key with registration steps and makes no request', async () => {
    const s = setup({ key: undefined });
    for (const [tool, args] of [
      [s.search, { query: 'inflasi' }],
      [s.get, { variable_id: 145 }],
    ] as const) {
      const r = await s.run(tool, args);
      expect(r.isError).toBe(true);
      const t = r.content[0]?.text ?? '';
      expect(t).toContain('requires_api_key');
      expect(t).toContain('https://webapi.bps.go.id/developer/');
      expect(t).toContain('BPS_API_KEY');
    }
    expect(s.calls).toHaveLength(0);
  });
  it('nusa_sources reports the key status without revealing a key', async () => {
    const withKey = setup();
    const noKey = setup({ key: undefined });
    const st = (p: BpsProvider) => sourcesTool([p], new Set());
    const a = await st(withKey.bps).exec({}, new Logger('silent'));
    const b = await st(noKey.bps).exec({}, new Logger('silent'));
    const get = (r: typeof a) =>
      (
        r.structuredContent as {
          data: { sources: { id: string; apiKey: string; registrationHint?: string }[] };
        }
      ).data.sources.find((x) => x.id === 'bps')!;
    expect(get(a).apiKey).toBe('configured');
    expect(get(a).registrationHint).toBeUndefined();
    expect(get(b).apiKey).toBe('missing');
    expect(get(b).registrationHint).toContain('webapi.bps.go.id');
    expect(JSON.stringify([a, b])).not.toContain(SECRET);
  });
});

describe('BPS with a key (synthetic fixtures)', () => {
  it('searches indicators across pages and filters locally, with the envelope', async () => {
    const s = setup();
    const r = await s.run(s.search, { query: 'inflasi' });
    const sc = r.structuredContent as {
      attribution: string;
      warnings: string[];
      data: {
        results: { title: string; value?: number | string }[];
        filteredLocally: boolean;
        scannedPages: number;
      };
    };
    expect(sc.attribution).toBe('This service uses the Badan Pusat Statistik (BPS) API.');
    expect(sc.data.results.map((x) => x.title)).toEqual(['Inflasi', 'Inflasi Bulanan']);
    expect(sc.data.filteredLocally).toBe(true);
    expect(sc.data.scannedPages).toBe(2);
    expect(sc.warnings.join(' ')).toContain('filtered locally');
    expect(r.content[0]?.text).toContain('Badan Pusat Statistik');
  });
  it('lists variables and content search rows, sanitized and flattened', async () => {
    const s = setup();
    const v = await s.run(s.search, { query: 'penerangaan', type: 'variable' });
    expect(
      (v.structuredContent as { data: { results: { id: number }[] } }).data.results[0]?.id,
    ).toBe(145);
    const p = await s.run(s.search, { query: 'statistik indonesia', type: 'publication' });
    const row = (
      p.structuredContent as {
        data: { results: { id: string; fields: Record<string, unknown> }[] };
      }
    ).data.results[0]!;
    expect(row.id).toBe('abc123');
    expect(row.fields).not.toHaveProperty('extra');
    expect(row.fields.title).toBe('Statistik Indonesia 2026');
    expect(s.calls.find((c) => c.includes('/searching/'))).toContain('keyword=statistik+indonesia');
  });
  it('gets data: decodes datacontent into labelled rows, latest period by default', async () => {
    const s = setup();
    const r = await s.run(s.get, { variable_id: 145 });
    const sc = r.structuredContent as {
      warnings: string[];
      data: {
        variable: { unit: string; note: string };
        periodsUsed: { label: string }[];
        availablePeriods: unknown[];
        rows: { area: string; derived: string; period: string; value: number }[];
        totalRows: number;
      };
    };
    expect(sc.data.variable.unit).toBe('Persen');
    expect(sc.data.periodsUsed).toEqual([{ id: 101, label: '2001' }]);
    expect(sc.data.totalRows).toBe(3);
    expect(sc.data.rows).toContainEqual(
      expect.objectContaining({
        area: 'JAWA TENGAH',
        derived: 'Listrik PLN',
        period: '2001',
        value: 90.2,
      }),
    );
    expect(sc.warnings.join(' ')).toContain('Latest period');
    expect(r.content[0]?.text).toContain('Persen');
  });
  it('respects limit and truncated, and derives the BPS domain from a region code with a warning', async () => {
    const s = setup({
      routes: {
        '/model/th/domain/3300': () => json(fx('periods-145.json')),
        '/model/data/domain/3300/var/145/th/101': () => json(fx('data-145-th101.json')),
      },
    });
    const r = await s.run(s.get, { variable_id: 145, region_code: '33', limit: 1 });
    const sc = r.structuredContent as {
      warnings: string[];
      data: { domain: string; rows: unknown[]; truncated: boolean };
    };
    expect(sc.data.domain).toBe('3300');
    expect(sc.data.rows).toHaveLength(1);
    expect(sc.data.truncated).toBe(true);
    expect(sc.warnings.join(' ')).toContain('derived from region code');
  });
  it('refuses to derive a BPS domain for the Papua provinces and accepts an explicit domain', async () => {
    const s = setup();
    const derived = await s.run(s.get, { variable_id: 145, region_code: '94' });
    expect(derived.isError).toBe(true);
    expect(JSON.stringify(derived.content)).toContain('explicitly');
    const explicit = await s.run(s.get, { variable_id: 145, region_code: '94', domain: '0000' });
    expect(explicit.isError).not.toBe(true);
  });
  it('maps BPS 401 KEY_MISSING to requires_api_key without leaking the key and does not trip the breaker', async () => {
    const s = setup({ routes: { '/indicators/': () => json(fx('key-missing-401.json'), 401) } });
    for (let i = 0; i < 8; i++) {
      const r = await s.run(s.search, { query: 'inflasi', page: i + 1 });
      expect(r.isError).toBe(true);
      expect(r.content[0]?.text).toContain('requires_api_key');
    }
    expect(s.bps.health().breaker).toBe('closed');
    expect(JSON.stringify(s.lines) + s.calls.length).not.toContain('KEY_MISSING');
  });
  it('not-available responses become empty results or not_found, never fabricated data', async () => {
    const s = setup({ routes: { '/indicators/': () => json(fx('not-available.json'), 404) } });
    const r = await s.run(s.search, { query: 'apa saja' });
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain('not_found');
    const g = await s.run(s.get, { variable_id: 999 });
    expect(g.isError).toBe(true);
  });
  it('schema drift: undecodable datacontent keys raise upstream_schema_changed', () => {
    const j = JSON.parse(fx('data-145-th101.json'));
    j.datacontent['mystery-key'] = 1;
    expect(() => parseData(j)).toThrowError(
      expect.objectContaining({ code: 'upstream_schema_changed' }),
    );
    expect(() => parseData({ nope: true })).toThrowError(
      expect.objectContaining({ code: 'upstream_schema_changed' }),
    );
  });
  it('the API key never appears in outputs, errors or logs', async () => {
    const s = setup({ routes: { '/model/data/': () => new Response('boom', { status: 500 }) } });
    const outputs = [
      await s.run(s.search, { query: 'inflasi' }),
      await s.run(s.get, { variable_id: 145 }),
      await s.run(s.search, { query: 'x', domain: '12' }),
    ];
    const all = JSON.stringify(outputs) + s.lines.join('\n');
    expect(all).not.toContain(SECRET);
    expect(s.calls.some((c) => c.includes(SECRET))).toBe(true); // it is sent upstream, only there
  });
  it('validates inputs', async () => {
    const s = setup();
    expect((await s.run(s.search, { query: '' })).isError).toBe(true);
    expect((await s.run(s.get, { variable_id: -1 })).isError).toBe(true);
    expect((await s.run(s.get, { variable_id: 145, domain: '12' })).isError).toBe(true);
  });
});
