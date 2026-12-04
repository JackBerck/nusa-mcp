// Offline benchmark: region index and cached tool paths using saved fixtures. No network.
import { performance } from 'node:perf_hooks';
import { Logger } from '../src/core/logger.js';
import { regions, RegionIndex } from '../src/domain/regions.js';
import { earthquakeTools } from '../src/tools/bmkg.js';
import { regionTools } from '../src/tools/region.js';
import { fixtureFetch, makeBmkg } from '../test/helpers/bmkg.js';

const log = new Logger('silent');
const pct = (a: number[], p: number) =>
  [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
const ms = (n: number) => `${n.toFixed(2)} ms`;

const t0 = performance.now();
const idx = RegionIndex.loadBundled();
console.log(`region index load (cold): ${ms(performance.now() - t0)} for ${idx.size} rows`);

const queries = [
  'Jogja',
  'Kab. Purbalingga',
  'Purwokerto',
  'Tambakreja Kedungreja',
  'Surabaya',
  'Sidorejo',
  'Kota Bandung',
  'kedungreja',
];
const typo = performance.now();
idx.search('purbalinga');
console.log(`first typo search (builds trigram index): ${ms(performance.now() - typo)}`);
const times: number[] = [];
for (let i = 0; i < 2000; i++) {
  const q = queries[i % queries.length] as string;
  const s = performance.now();
  idx.search(q, { limit: 5 });
  times.push(performance.now() - s);
}
console.log(
  `region search x2000: p50 ${ms(pct(times, 0.5))}, p95 ${ms(pct(times, 0.95))}, p99 ${ms(pct(times, 0.99))}`,
);

const search = regionTools(() => regions())[0]!;
const tt: number[] = [];
for (let i = 0; i < 500; i++) {
  const s = performance.now();
  await search.exec({ query: queries[i % queries.length], limit: 5 }, log);
  tt.push(performance.now() - s);
}
console.log(
  `nusa_region_search tool x500 (incl. schema + envelope): p50 ${ms(pct(tt, 0.5))}, p99 ${ms(pct(tt, 0.99))}`,
);

const f = fixtureFetch();
const latest = earthquakeTools(makeBmkg(f.impl))[0]!;
const miss = performance.now();
await latest.exec({ kind: 'latest' }, log);
const missMs = performance.now() - miss;
const hit: number[] = [];
for (let i = 0; i < 1000; i++) {
  const s = performance.now();
  await latest.exec({ kind: 'latest' }, log);
  hit.push(performance.now() - s);
}
console.log(
  `earthquake_latest: cache miss (fixture fetch, parse) ${ms(missMs)}; cache hit x1000 p50 ${ms(pct(hit, 0.5))}, p99 ${ms(pct(hit, 0.99))}; upstream calls: ${f.calls.length}`,
);
