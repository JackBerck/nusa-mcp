#!/usr/bin/env node
// Builds data/regions.tsv.gz and data/regions.meta.json from the SQL dumps in data-src/.
// Inputs (not committed): data-src/wilayah.sql, data-src/wilayah_level_1_2.sql
// Usage: node scripts/build-regions.mjs [--commit <sha>]
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => path.join(root, 'data-src', f);
const args = process.argv.slice(2);
const commit = args[args.indexOf('--commit') + 1] ?? 'unknown';

async function lines(file, onLine) {
  const hash = createHash('sha256');
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    hash.update(line + '\n');
    onLine(line);
  }
  return hash.digest('hex');
}

const NAME_ROW = /^\('([0-9.]+)','((?:[^']|'')*)'\)[,;]?\s*$/;
const rows = [];
const sha1 = await lines(src('wilayah.sql'), (l) => {
  const m = NAME_ROW.exec(l);
  if (m) rows.push([m[1], m[2].replaceAll("''", "'")]);
});

// Level 1-2 file: ('kode','nama','ibukota', lat, lng, elv, tz, luas, penduduk, '[path...
const L12 =
  /^\('([0-9.]+)','((?:[^']|'')*)',(?:'((?:[^']|'')*)'|NULL),\s*(-?[\d.eE+-]+|NULL),\s*(-?[\d.eE+-]+|NULL),\s*[^,]*,\s*(-?\d+|NULL),/;
const geo = {};
const sha2 = await lines(src('wilayah_level_1_2.sql'), (l) => {
  const m = L12.exec(l);
  if (!m) return;
  const num = (v) => (v === 'NULL' || v === undefined ? null : Number(v));
  geo[m[1]] = {
    capital: m[3] ? m[3].replaceAll("''", "'") : null,
    lat: num(m[4]) === null ? null : Math.round(num(m[4]) * 1e5) / 1e5,
    lon: num(m[5]) === null ? null : Math.round(num(m[5]) * 1e5) / 1e5,
    tz: num(m[6]),
  };
});

rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const counts = { province: 0, regency: 0, district: 0, village: 0 };
const lv = ['province', 'regency', 'district', 'village'];
for (const [k] of rows) counts[lv[k.split('.').length - 1]]++;

const tsv = rows.map(([k, n]) => `${k}\t${n}`).join('\n') + '\n';
mkdirSync(path.join(root, 'data'), { recursive: true });
writeFileSync(
  path.join(root, 'data', 'regions.tsv.gz'),
  gzipSync(Buffer.from(tsv, 'utf8'), { level: 9 }),
);
const meta = {
  datasetVersion: 'kepmendagri-2025',
  legalBasis: 'Kepmendagri No. 300.2.2-2138 Tahun 2025, amended by No. 300.2.2-2430 Tahun 2025',
  builtFrom: {
    repo: 'https://github.com/cahyadsn/wilayah',
    commit,
    files: { 'db/wilayah.sql': sha1, 'db/wilayah_level_1_2.sql': sha2 },
    note: 'Third-party SQL dump (MIT code). The dump header cites Kepmendagri 2138/2025; the repo README cites 2430/2025. Verify against the official annex.',
  },
  counts,
  geo,
};
writeFileSync(path.join(root, 'data', 'regions.meta.json'), JSON.stringify(meta));
console.log(JSON.stringify({ rows: rows.length, counts, geoEntries: Object.keys(geo).length }));
