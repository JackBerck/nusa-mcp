// Live contract test for BPS. Skipped unless BPS_API_KEY is set. The key is read from the
// environment only and is never printed. Run: BPS_API_KEY=... npm run test:live
import { describe, expect, it } from 'vitest';
import { HttpClient } from '../../src/core/http.js';
import { ALL_UPSTREAM_HOSTS } from '../../src/providers/catalog.js';
import { BpsProvider } from '../../src/providers/bps/provider.js';

const key = process.env.BPS_API_KEY;

describe.skipIf(!key)('BPS live contract', () => {
  const http = new HttpClient({
    allowedHosts: ALL_UPSTREAM_HOSTS,
    userAgent: `nusa-mcp-live-contract (unofficial; ${process.env.NUSA_CONTACT ?? 'no contact set'})`,
    timeoutMs: 20000,
    maxBytes: 5_000_000,
  });
  const bps = new BpsProvider(http, key);

  it('lists strategic indicators for the national domain', async () => {
    const r = await bps.indicators({ domain: '0000', page: 1, lang: 'ind' });
    expect(r.value.available).toBe(true);
    expect(r.value.items.length).toBeGreaterThan(0);
  });
  it('lists variables, periods and decodes data for the first variable that has periods', async () => {
    const vars = await bps.variables({ domain: '0000', page: 1, lang: 'ind' });
    expect(vars.value.items.length).toBeGreaterThan(0);
    for (const v of vars.value.items.slice(0, 5)) {
      const per = await bps.periods({ domain: '0000', variableId: v.var_id, lang: 'ind' });
      const last = [...per.value.items].sort((a, b) => a.th_id - b.th_id).at(-1);
      if (!last) continue;
      const d = await bps.data({
        domain: '0000',
        variableId: v.var_id,
        periodIds: [last.th_id],
        lang: 'ind',
      });
      expect(d.value.available).toBe(true);
      expect(d.value.rows.length).toBeGreaterThan(0);
      return;
    }
    throw new Error('no variable with periods among the first five');
  });
  it('content search envelope parses', async () => {
    const r = await bps.search({
      domain: '0000',
      model: 'publication',
      keyword: 'statistik',
      page: 1,
      lang: 'ind',
    });
    expect(r.value.page.page).toBe(1);
  });
});
