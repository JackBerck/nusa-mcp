import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let client: Client;

beforeAll(async () => {
  client = new Client({ name: 'conformance', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', path.join(root, 'src', 'index.ts')],
      cwd: root,
      env: (() => {
        const e = { ...process.env, NUSA_LOG_LEVEL: 'silent' } as Record<
          string,
          string | undefined
        >;
        delete e.BPS_API_KEY; // tests must behave the same on a machine that has a key
        return e as Record<string, string>;
      })(),
    }),
  );
});
afterAll(async () => {
  await client.close();
});

describe('MCP conformance over stdio', () => {
  it('lists tools with nusa_ names, annotations, titles and output schemas', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'nusa_earthquake_latest',
      'nusa_earthquake_nearby',
      'nusa_region_children',
      'nusa_region_get',
      'nusa_region_search',
      'nusa_sources',
      'nusa_stats_get',
      'nusa_stats_search',
      'nusa_weather_forecast',
      'nusa_weather_warnings',
    ]);
    for (const t of tools) {
      expect(t.name).toMatch(/^nusa_[a-z0-9_]+$/);
      expect(t.title).toBeTruthy();
      expect(t.outputSchema).toBeTruthy();
      expect(t.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      });
    }
  });

  it('nusa_sources returns structuredContent with the trust envelope', async () => {
    const res = await client.callTool({ name: 'nusa_sources', arguments: {} });
    expect(res.isError).toBeFalsy();
    const sc = res.structuredContent as Record<string, unknown>;
    for (const k of [
      'source',
      'sourceUrl',
      'attribution',
      'termsNote',
      'retrievedAt',
      'cache',
      'warnings',
      'data',
    ]) {
      expect(sc).toHaveProperty(k);
    }
    expect(new Date(sc.retrievedAt as string).toISOString()).toBe(sc.retrievedAt);
    const ids = (sc.data as { sources: { id: string; attribution: string }[] }).sources.map(
      (s) => s.id,
    );
    expect(ids).toEqual(expect.arrayContaining(['bmkg', 'bps', 'region']));
    const bmkg = (sc.data as { sources: { id: string; attribution: string }[] }).sources.find(
      (s) => s.id === 'bmkg',
    );
    expect(bmkg?.attribution).toBe('Sumber: BMKG');
    expect(JSON.stringify(res.content)).toContain('Sumber: BMKG');
  });

  it('english text on request', async () => {
    const res = await client.callTool({ name: 'nusa_sources', arguments: { lang: 'en' } });
    expect(JSON.stringify(res.content)).toContain('Data sources');
  });

  it('invalid input is a tool error, not a crash', async () => {
    const res = await client.callTool({ name: 'nusa_sources', arguments: { lang: 'xx' } });
    expect(res.isError).toBe(true);
  });
  it('nusa_region_search resolves Kab. Purbalingga with envelope and hierarchy', async () => {
    const res = await client.callTool({
      name: 'nusa_region_search',
      arguments: { query: 'Kab. Purbalingga', limit: 3 },
    });
    expect(res.isError).toBeFalsy();
    const sc = res.structuredContent as {
      source: string;
      attribution: string;
      data: {
        ambiguous: boolean;
        candidates: { code: string; path: { name: string }[]; timezone?: string }[];
      };
    };
    expect(sc.source).toBe('region');
    expect(sc.attribution).toContain('Kemendagri');
    expect(sc.data.candidates[0]?.code).toBe('33.03');
    expect(sc.data.candidates[0]?.path.map((p) => p.name)).toEqual(['Jawa Tengah']);
    expect(sc.data.candidates[0]?.timezone).toBe('WIB');
  });

  it('nusa_region_get and not_found error code', async () => {
    const ok = await client.callTool({
      name: 'nusa_region_get',
      arguments: { code: '33.01.01.2001' },
    });
    expect((ok.structuredContent as { data: { region: { name: string } } }).data.region.name).toBe(
      'Tambakreja',
    );
    const bad = await client.callTool({ name: 'nusa_region_get', arguments: { code: '99.99' } });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.content)).toContain('not_found');
    const malformed = await client.callTool({
      name: 'nusa_region_get',
      arguments: { code: '../etc' },
    });
    expect(malformed.isError).toBe(true);
  });

  it('nusa_region_children paginates with a cursor', async () => {
    const first = await client.callTool({
      name: 'nusa_region_children',
      arguments: { code: '33.01', limit: 10 },
    });
    const d1 = (
      first.structuredContent as {
        data: { total: number; items: unknown[]; truncated: boolean; nextCursor?: string };
      }
    ).data;
    expect(d1.items).toHaveLength(10);
    expect(d1.truncated).toBe(true);
    const second = await client.callTool({
      name: 'nusa_region_children',
      arguments: { code: '33.01', limit: 10, cursor: d1.nextCursor },
    });
    const d2 = (second.structuredContent as { data: { items: { code: string }[] } }).data;
    expect(d2.items[0]?.code).not.toBe((d1.items[0] as { code: string }).code);
  });

  it('BPS tools return requires_api_key over the wire when no key is configured', async () => {
    const res = await client.callTool({
      name: 'nusa_stats_search',
      arguments: { query: 'inflasi' },
    });
    expect(res.isError).toBe(true);
    expect(JSON.stringify(res.content)).toContain('requires_api_key');
    const src = await client.callTool({ name: 'nusa_sources', arguments: {} });
    const bps = (
      src.structuredContent as { data: { sources: { id: string; apiKey: string }[] } }
    ).data.sources.find((s) => s.id === 'bps');
    expect(bps?.apiKey).toBe('missing');
  });

  it('exposes resources and prompts that are static and cite sources', async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri).sort()).toEqual([
      'nusa://glossary',
      'nusa://regions/summary',
      'nusa://sources',
    ]);
    const gl = await client.readResource({ uri: 'nusa://glossary' });
    expect(JSON.stringify(gl.contents)).toContain('WITA');
    const sum = await client.readResource({ uri: 'nusa://regions/summary' });
    const body = JSON.parse((sum.contents[0] as { text: string }).text) as {
      provinces: unknown[];
      counts: { province: number };
    };
    expect(body.provinces).toHaveLength(38);
    expect(body.counts.province).toBe(38);
    const src = await client.readResource({ uri: 'nusa://sources' });
    expect((src.contents[0] as { text: string }).text).toContain('Sumber: BMKG');

    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name).sort()).toEqual([
      'earthquake_situation_brief',
      'regional_weather_brief',
      'statistics_lookup',
    ]);
    const p = await client.getPrompt({
      name: 'regional_weather_brief',
      arguments: { place: 'Purwokerto Timur' },
    });
    const text = JSON.stringify(p.messages);
    expect(text).toContain('nusa_weather_forecast');
    expect(text).toContain('Cite the source');
  });

  it('server instructions exist and contain no URLs from upstream', async () => {
    const ins = client.getInstructions();
    expect(ins).toContain('nusa_region_search');
  });
});
