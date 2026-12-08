// Cross-checks the bundled region dataset against BMKG, which keys its forecasts by
// Kemendagri village code (adm4). Samples two villages per province and compares code and name.
// Needs network access to api.bmkg.go.id and a built project (npm run build).
//   node scripts/verify-regions-bmkg.mjs
// Behind an HTTPS proxy on Node 22.21+: NODE_USE_ENV_PROXY=1 node scripts/verify-regions-bmkg.mjs
import { RegionIndex } from '../dist/domain/regions.js';

const index = RegionIndex.loadBundled();
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sample = [];
for (const province of index.provinces()) {
  const villages = index.children(province.code, 'village');
  sample.push(
    villages[Math.floor(villages.length * 0.3)],
    villages[Math.floor(villages.length * 0.8)],
  );
}

let matched = 0;
const mismatched = [];
const unavailable = [];
for (const village of sample.filter(Boolean)) {
  try {
    const res = await fetch(`https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${village.code}`, {
      headers: { 'user-agent': 'nusa-mcp-region-check (unofficial community tool)' },
    });
    if (res.status !== 200) {
      unavailable.push(`${village.code} ${village.name}: HTTP ${res.status}`);
    } else {
      const loc = (await res.json()).lokasi ?? {};
      if (loc.adm4 === village.code && norm(loc.desa ?? '') === norm(village.name)) matched++;
      else mismatched.push(`${village.code} dataset="${village.name}" bmkg="${loc.desa}"`);
    }
  } catch (err) {
    unavailable.push(`${village.code} ${village.name}: ${err.message}`);
  }
  await sleep(1100); // stay far below BMKG's documented 60 requests per minute
}
console.log(JSON.stringify({ sampled: sample.length, matched, mismatched, unavailable }, null, 2));
process.exit(mismatched.length > 0 ? 1 : 0);
