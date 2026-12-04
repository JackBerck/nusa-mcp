import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/core/config.js';
import { Logger } from '../src/core/logger.js';

describe('config', () => {
  it('has safe defaults and needs nothing for tier A', () => {
    const c = loadConfig({});
    expect(c.bpsApiKey).toBeUndefined();
    expect(c.httpTimeoutMs).toBe(10000);
    expect(c.disabledProviders.size).toBe(0);
  });
  it('parses provider disable list', () => {
    expect([...loadConfig({ NUSA_DISABLE_PROVIDERS: 'BPS, bmkg' }).disabledProviders]).toEqual([
      'bps',
      'bmkg',
    ]);
  });
  it('error names the variable but never the value', () => {
    expect(() => loadConfig({ NUSA_HTTP_TIMEOUT_MS: 'super-secret-xyz' })).toThrowError(
      /NUSA_HTTP_TIMEOUT_MS/,
    );
    try {
      loadConfig({ NUSA_HTTP_TIMEOUT_MS: 'super-secret-xyz' });
    } catch (e) {
      expect(String(e)).not.toContain('super-secret-xyz');
    }
  });
});

describe('version', () => {
  it('VERSION matches package.json', async () => {
    const { readFileSync } = await import('node:fs');
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    const { VERSION } = await import('../src/core/config.js');
    expect(VERSION).toBe(pkg.version);
  });
});

describe('logger', () => {
  it('redacts secrets and truncates long strings', () => {
    const lines: string[] = [];
    const log = new Logger('debug', {}, (l) => lines.push(l));
    log.info('x', {
      bpsApiKey: 'abc123',
      nested: { Authorization: 'Bearer t' },
      big: 'y'.repeat(1000),
    });
    const out = lines.join('');
    expect(out).not.toContain('abc123');
    expect(out).not.toContain('Bearer t');
    expect(out.length).toBeLessThan(600);
  });
  it('respects level', () => {
    const lines: string[] = [];
    new Logger('warn', {}, (l) => lines.push(l)).info('hidden');
    expect(lines).toHaveLength(0);
  });
});
