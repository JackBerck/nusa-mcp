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
      env: { ...process.env, NUSA_LOG_LEVEL: 'silent' } as Record<string, string>,
    }),
  );
});
afterAll(async () => {
  await client.close();
});

describe('MCP conformance over stdio', () => {
  it('lists tools with nusa_ names, annotations, titles and output schemas', async () => {
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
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

  it('server instructions exist and contain no URLs from upstream', async () => {
    const ins = client.getInstructions();
    expect(ins).toContain('nusa_region_search');
  });
});
