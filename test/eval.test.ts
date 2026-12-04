import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HttpClient, type FetchLike } from '../src/core/http.js';
import { Logger } from '../src/core/logger.js';
import { TokenBucket } from '../src/core/resilience.js';
import { BpsProvider } from '../src/providers/bps/provider.js';
import { ALL_UPSTREAM_HOSTS } from '../src/providers/catalog.js';
import { bpsTools } from '../src/tools/bps.js';
import { earthquakeTools, weatherTools } from '../src/tools/bmkg.js';
import type { ToolDef } from '../src/tools/define.js';
import { regionTools } from '../src/tools/region.js';
import { sourcesTool } from '../src/tools/sources.js';
import { fixtureFetch, makeBmkg } from './helpers/bmkg.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cases = JSON.parse(readFileSync(path.join(root, 'eval', 'cases.json'), 'utf8'))
  .cases as Case[];
const bpsFx = (n: string) =>
  readFileSync(path.join(root, 'fixtures', 'bps', 'synthetic', n), 'utf8');

interface Step {
  tool: string;
  args: Record<string, unknown>;
  checks?: Record<string, unknown>;
  exists?: string[];
  textContains?: string;
  expectError?: string;
}
interface Case {
  id: string;
  question: string;
  bpsKey?: boolean;
  steps: Step[];
}

function get(obj: unknown, p: string): unknown {
  return p
    .split('.')
    .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
}

function bpsFetch(): FetchLike {
  const j = (b: string) =>
    new Response(b, { status: 200, headers: { 'content-type': 'application/json' } });
  return async (url) => {
    if (url.includes('/indicators/')) return j(bpsFx('indicators-page1.json'));
    if (url.includes('/model/var/')) return j(bpsFx('variables-page1.json'));
    if (url.includes('/model/th/')) return j(bpsFx('periods-145.json'));
    if (url.includes('/model/data/')) return j(bpsFx('data-145-th101.json'));
    return new Response('', { status: 404 });
  };
}

function toolbox(withKey: boolean): Map<string, ToolDef> {
  const f = fixtureFetch();
  const bmkg = makeBmkg(f.impl);
  const http = new HttpClient({
    allowedHosts: ALL_UPSTREAM_HOSTS,
    userAgent: 'eval',
    timeoutMs: 2000,
    maxBytes: 1_000_000,
    fetchImpl: bpsFetch(),
    sleep: async () => undefined,
    maxRetries: 0,
  });
  const bps = new BpsProvider(
    http,
    withKey ? 'EVAL-KEY' : undefined,
    true,
    new TokenBucket(1000, 1000),
  );
  const tools = [
    ...regionTools(),
    ...earthquakeTools(bmkg),
    ...weatherTools(bmkg),
    ...bpsTools(bps),
    sourcesTool([bmkg, bps], new Set()),
  ];
  return new Map(tools.map((t) => [t.name, t]));
}

describe('offline evaluation: question -> expected tool calls', () => {
  it('has at least 20 cases covering every tool', () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
    const used = new Set(cases.flatMap((c) => c.steps.map((s) => s.tool)));
    for (const t of [
      'nusa_region_search',
      'nusa_region_get',
      'nusa_region_children',
      'nusa_earthquake_latest',
      'nusa_earthquake_nearby',
      'nusa_weather_forecast',
      'nusa_weather_warnings',
      'nusa_stats_search',
      'nusa_stats_get',
      'nusa_sources',
    ]) {
      expect(used.has(t), `no eval case uses ${t}`).toBe(true);
    }
  });

  for (const c of cases) {
    it(`${c.id}: ${c.question}`, async () => {
      const box = toolbox(c.bpsKey !== false);
      const results: unknown[] = [];
      for (const [i, step] of c.steps.entries()) {
        const tool = box.get(step.tool);
        expect(tool, `unknown tool ${step.tool}`).toBeTruthy();
        const args = JSON.parse(JSON.stringify(step.args), (_k, v) => {
          if (typeof v === 'string' && /^\$\d+\./.test(v)) {
            const [, n, rest] = /^\$(\d+)\.(.+)$/.exec(v) as RegExpExecArray;
            return get(results[Number(n) - 1], rest as string);
          }
          return v;
        });
        const res = await tool!.exec(args, new Logger('silent'));
        results.push(res);
        if (step.expectError) {
          expect(res.isError, `step ${i + 1} should fail`).toBe(true);
          expect(res.content[0]?.text).toContain(step.expectError);
          continue;
        }
        expect(res.isError, `step ${i + 1} failed: ${res.content[0]?.text}`).toBeFalsy();
        // result shape: structuredContent must satisfy the tool's outputSchema
        expect(tool!.outputSchema.safeParse(res.structuredContent).success).toBe(true);
        for (const [p, want] of Object.entries(step.checks ?? {})) {
          expect(get(res, p), `${c.id} step ${i + 1} ${p}`).toEqual(want);
        }
        for (const p of step.exists ?? []) expect(get(res, p), `${c.id} ${p}`).toBeDefined();
        if (step.textContains) expect(res.content[0]?.text).toContain(step.textContains);
      }
    });
  }
});
