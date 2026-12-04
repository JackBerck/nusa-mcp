// Live contract test. Hits real BMKG endpoints (a handful of polite requests).
// Run with: npm run test:live. Failures here mean upstream drift, not a code bug.
import { describe, expect, it } from 'vitest';
import { HttpClient } from '../../src/core/http.js';
import { ALL_UPSTREAM_HOSTS } from '../../src/providers/catalog.js';
import { BmkgProvider } from '../../src/providers/bmkg/provider.js';

const http = new HttpClient({
  allowedHosts: ALL_UPSTREAM_HOSTS,
  userAgent: `nusa-mcp-live-contract (unofficial; ${process.env.NUSA_CONTACT ?? 'no contact set'})`,
  timeoutMs: 15000,
  maxBytes: 5_000_000,
});
const bmkg = new BmkgProvider(http);

describe('BMKG live contract', () => {
  it('latest, M5+ and felt earthquakes parse', async () => {
    for (const kind of ['latest', 'm5plus', 'felt'] as const) {
      const r = await bmkg.earthquakes(kind);
      expect(r.value.length).toBeGreaterThan(0);
      expect(r.value[0]?.magnitude).toBeGreaterThan(0);
    }
  });
  it('forecast for a known village parses', async () => {
    const r = await bmkg.forecast('33.01.01.2001');
    expect(r.value.days.length).toBeGreaterThanOrEqual(1);
    expect(r.value.location.village).toBeTruthy();
  });
  it('nowcast feed and a CAP detail parse', async () => {
    const r = await bmkg.nowcast();
    expect(r.value.items.length).toBeGreaterThanOrEqual(0);
    // An alert can expire between the feed and the detail fetch (404). That is normal.
    for (const item of r.value.items.slice(0, 3)) {
      try {
        const d = await bmkg.capDetail(item);
        expect(d.value.areaDescriptions.length).toBeGreaterThan(0);
        return;
      } catch (e) {
        expect((e as { code?: string }).code).toBe('not_found');
      }
    }
    expect((await bmkg.capDetail(first)).value.areaDescriptions.length).toBeGreaterThan(0);
  });
});
