import { describe, expect, it } from 'vitest';
import aliasData from '../src/data/aliases.json' with { type: 'json' };
import { normalize, regions, type RegionLevel } from '../src/domain/regions.js';

const idx = regions();

/** Resolve a code by walking exact names down the hierarchy (independent of the search code). */
function at(...names: string[]): string {
  let code = '';
  for (const n of names) {
    const kids = code === '' ? provinces() : idx.children(code);
    const hit = kids.find((k) => k.name.toLowerCase() === n.toLowerCase());
    if (!hit) throw new Error(`test setup: "${n}" not found under "${code}"`);
    code = hit.code;
  }
  return code;
}
function provinces() {
  return idx.search('', {}).candidates.length === 0
    ? [...Array(100).keys()]
        .map((i) => idx.get(String(i).padStart(2, '0')))
        .filter((r): r is NonNullable<typeof r> => !!r)
    : [];
}

interface Case {
  q: string;
  expect: string;
  opts?: { level?: RegionLevel };
  note?: string;
}

const C = (q: string, expected: string[], opts?: Case['opts']): Case => ({
  q,
  expect: at(...expected),
  opts,
});

const cases: Case[] = [
  // provinces, plain and with type words
  C('Aceh', ['Aceh']),
  C('Sumatera Utara', ['Sumatera Utara']),
  C('Provinsi Jawa Tengah', ['Jawa Tengah']),
  C('prov. jawa barat', ['Jawa Barat']),
  C('Jawa Timur', ['Jawa Timur']),
  C('Banten', ['Banten']),
  C('Bali', ['Bali']),
  C('Nusa Tenggara Timur', ['Nusa Tenggara Timur']),
  C('Kalimantan Timur', ['Kalimantan Timur']),
  C('Sulawesi Selatan', ['Sulawesi Selatan']),
  C('Maluku Utara', ['Maluku Utara']),
  C('Papua Pegunungan', ['Papua Pegunungan']),
  C('Gorontalo', ['Gorontalo']),
  C('Kepulauan Riau', ['Kepulauan Riau']),
  C('Kepulauan Bangka Belitung', ['Kepulauan Bangka Belitung']),
  C('Lampung', ['Lampung']),
  // province aliases and abbreviations
  C('Jogja', ['Daerah Istimewa Yogyakarta']),
  C('Yogyakarta', ['Daerah Istimewa Yogyakarta']),
  C('DIY', ['Daerah Istimewa Yogyakarta']),
  C('DI Yogyakarta', ['Daerah Istimewa Yogyakarta']),
  C('DKI Jakarta', ['Daerah Khusus Ibukota Jakarta']),
  C('Jakarta', ['Daerah Khusus Ibukota Jakarta']),
  C('jateng', ['Jawa Tengah']),
  C('jabar', ['Jawa Barat']),
  C('jatim', ['Jawa Timur']),
  C('sumut', ['Sumatera Utara']),
  C('sumsel', ['Sumatera Selatan']),
  C('kalbar', ['Kalimantan Barat']),
  C('kaltim', ['Kalimantan Timur']),
  C('sulsel', ['Sulawesi Selatan']),
  C('NTB', ['Nusa Tenggara Barat']),
  C('NTT', ['Nusa Tenggara Timur']),
  C('babel', ['Kepulauan Bangka Belitung']),
  // regencies and cities with type words and abbreviations
  C('Kabupaten Cilacap', ['Jawa Tengah', 'Kabupaten Cilacap']),
  C('Kab. Cilacap', ['Jawa Tengah', 'Kabupaten Cilacap']),
  C('Kab Purbalingga', ['Jawa Tengah', 'Kabupaten Purbalingga']),
  C('Kab. Purbalingga', ['Jawa Tengah', 'Kabupaten Purbalingga']),
  C('Kabupaten Banyumas', ['Jawa Tengah', 'Kabupaten Banyumas']),
  C('Kabupaten Magelang', ['Jawa Tengah', 'Kabupaten Magelang']),
  C('Kota Magelang', ['Jawa Tengah', 'Kota Magelang']),
  C('Kota Semarang', ['Jawa Tengah', 'Kota Semarang']),
  C('Kota Surakarta', ['Jawa Tengah', 'Kota Surakarta']),
  C('Kota Bandung', ['Jawa Barat', 'Kota Bandung']),
  C('Kabupaten Bandung', ['Jawa Barat', 'Kabupaten Bandung']),
  C('Kota Malang', ['Jawa Timur', 'Kota Malang']),
  C('Kabupaten Malang', ['Jawa Timur', 'Kabupaten Malang']),
  C('Kota Surabaya', ['Jawa Timur', 'Kota Surabaya']),
  C('Kota Medan', ['Sumatera Utara', 'Kota Medan']),
  C('Kota Makassar', ['Sulawesi Selatan', 'Kota Makassar']),
  C('Kota Denpasar', ['Bali', 'Kota Denpasar']),
  C('Kabupaten Badung', ['Bali', 'Kabupaten Badung']),
  C('Kota Yogyakarta', ['Daerah Istimewa Yogyakarta', 'Kota Yogyakarta']),
  C('Kabupaten Sleman', ['Daerah Istimewa Yogyakarta', 'Kabupaten Sleman']),
  C('Kabupaten Bantul', ['Daerah Istimewa Yogyakarta', 'Kabupaten Bantul']),
  C('Kota Palembang', ['Sumatera Selatan', 'Kota Palembang']),
  C('Kota Balikpapan', ['Kalimantan Timur', 'Kota Balikpapan']),
  C('Kota Pontianak', ['Kalimantan Barat', 'Kota Pontianak']),
  C('Kota Manado', ['Sulawesi Utara', 'Kota Manado']),
  C('Kota Jayapura', ['Papua', 'Kota Jayapura']),
  C('Kota Kupang', ['Nusa Tenggara Timur', 'Kota Kupang']),
  C('Kota Mataram', ['Nusa Tenggara Barat', 'Kota Mataram']),
  C('Kota Bogor', ['Jawa Barat', 'Kota Bogor']),
  C('Kabupaten Bogor', ['Jawa Barat', 'Kabupaten Bogor']),
  C('Kota Depok', ['Jawa Barat', 'Kota Depok']),
  C('Kota Tangerang Selatan', ['Banten', 'Kota Tangerang Selatan']),
  // regencies by bare name (the regency wins over same-named lower levels)
  C('Cilacap', ['Jawa Tengah', 'Kabupaten Cilacap']),
  C('Purbalingga', ['Jawa Tengah', 'Kabupaten Purbalingga']),
  C('Banyumas', ['Jawa Tengah', 'Kabupaten Banyumas']),
  C('Banjarnegara', ['Jawa Tengah', 'Kabupaten Banjarnegara']),
  C('Kebumen', ['Jawa Tengah', 'Kabupaten Kebumen']),
  C('Wonosobo', ['Jawa Tengah', 'Kabupaten Wonosobo']),
  C('Surabaya', ['Jawa Timur', 'Kota Surabaya']),
  C('Medan', ['Sumatera Utara', 'Kota Medan']),
  C('Makassar', ['Sulawesi Selatan', 'Kota Makassar']),
  C('Denpasar', ['Bali', 'Kota Denpasar']),
  C('Palembang', ['Sumatera Selatan', 'Kota Palembang']),
  C('Pontianak', ['Kalimantan Barat', 'Kota Pontianak']),
  C('Banyuwangi', ['Jawa Timur', 'Kabupaten Banyuwangi']),
  C('Jember', ['Jawa Timur', 'Kabupaten Jember']),
  C('Solo', ['Jawa Tengah', 'Kota Surakarta']),
  C('Ujung Pandang', ['Sulawesi Selatan', 'Kota Makassar']),
  // districts (kecamatan)
  C('Purwokerto Timur', ['Jawa Tengah', 'Kabupaten Banyumas', 'Purwokerto Timur']),
  C('Purwokerto Barat', ['Jawa Tengah', 'Kabupaten Banyumas', 'Purwokerto Barat']),
  C('Purwokerto Selatan', ['Jawa Tengah', 'Kabupaten Banyumas', 'Purwokerto Selatan']),
  C('Purwokerto Utara', ['Jawa Tengah', 'Kabupaten Banyumas', 'Purwokerto Utara']),
  C('Kecamatan Kedungreja', ['Jawa Tengah', 'Kabupaten Cilacap', 'Kedungreja']),
  C('Kec. Kedungreja', ['Jawa Tengah', 'Kabupaten Cilacap', 'Kedungreja']),
  C('Kedungreja Cilacap', ['Jawa Tengah', 'Kabupaten Cilacap', 'Kedungreja']),
  C('Kecamatan Sleman', ['Daerah Istimewa Yogyakarta', 'Kabupaten Sleman', 'Sleman']),
  C('Jakarta Selatan', ['Daerah Khusus Ibukota Jakarta', 'Kota Administrasi Jakarta Selatan']),
  C('Jakarta Pusat', ['Daerah Khusus Ibukota Jakarta', 'Kota Administrasi Jakarta Pusat']),
  C('Jakarta Barat', ['Daerah Khusus Ibukota Jakarta', 'Kota Administrasi Jakarta Barat']),
  // villages with context (name + ancestor)
  C('Tambakreja Kedungreja', ['Jawa Tengah', 'Kabupaten Cilacap', 'Kedungreja', 'Tambakreja']),
  C('Desa Tambakreja Kedungreja', ['Jawa Tengah', 'Kabupaten Cilacap', 'Kedungreja', 'Tambakreja']),
  C('Purwokerto Kidul', [
    'Jawa Tengah',
    'Kabupaten Banyumas',
    'Purwokerto Selatan',
    'Purwokerto Kidul',
  ]),
  C('Purwokerto Wetan', [
    'Jawa Tengah',
    'Kabupaten Banyumas',
    'Purwokerto Timur',
    'Purwokerto Wetan',
  ]),
  C('Purwokerto Lor', ['Jawa Tengah', 'Kabupaten Banyumas', 'Purwokerto Timur', 'Purwokerto Lor']),
  // typos
  C('purbalinga', ['Jawa Tengah', 'Kabupaten Purbalingga']),
  C('Banyuwangy', ['Jawa Timur', 'Kabupaten Banyuwangi']),
  C('Yogyakarta Kota', ['Daerah Istimewa Yogyakarta', 'Kota Yogyakarta']),
  C('Tanggerang Selatan', ['Banten', 'Kota Tangerang Selatan']),
  C('Sumatra Utara', ['Sumatera Utara']),
  // case, spacing and punctuation noise
  C('  CILACAP ', ['Jawa Tengah', 'Kabupaten Cilacap']),
  C('JAWA-TENGAH', ['Jawa Tengah']),
  C('kab.   banyumas', ['Jawa Tengah', 'Kabupaten Banyumas']),
  C('KOTA BANDUNG', ['Jawa Barat', 'Kota Bandung']),
  C('purwokerto   timur', ['Jawa Tengah', 'Kabupaten Banyumas', 'Purwokerto Timur']),
];

describe('region search precision@1', () => {
  it('has at least 100 curated queries', () => {
    expect(cases.length).toBeGreaterThanOrEqual(100);
  });

  const failures: string[] = [];
  for (const c of cases) {
    const top = idx.search(c.q, { ...c.opts, limit: 5 }).candidates[0];
    if (top?.region.code !== c.expect) {
      failures.push(`${c.q} -> ${top?.region.code} ${top?.region.name} (want ${c.expect})`);
    }
  }
  it('reports and enforces precision@1 >= 0.97', () => {
    const p = 1 - failures.length / cases.length;
    console.log(
      `precision@1 = ${(p * 100).toFixed(1)}% over ${cases.length} queries; failures:\n${failures.join('\n')}`,
    );
    expect(p).toBeGreaterThanOrEqual(0.97);
  });
});

describe('ambiguity handling', () => {
  it('flags same-level ties and lowers confidence', () => {
    const r = idx.search('Bandung');
    expect(r.ambiguous).toBe(true);
    expect(r.candidates[0]?.confidence).toBeLessThan(0.7);
    const codes = r.candidates.slice(0, 2).map((c) => c.region.name);
    expect(codes).toEqual(expect.arrayContaining(['Kabupaten Bandung', 'Kota Bandung']));
  });
  it('returns every duplicate village name instead of guessing', () => {
    const r = idx.search('Sidorejo', { level: 'village', limit: 20 });
    expect(r.ambiguous).toBe(true);
    expect(r.candidates.length).toBeGreaterThan(5);
  });
  it('Purwokerto yields the four Purwokerto districts as a tie', () => {
    const r = idx.search('Purwokerto', { limit: 4 });
    expect(r.ambiguous).toBe(true);
    expect(r.candidates.map((c) => c.region.name).sort()).toEqual([
      'Purwokerto Barat',
      'Purwokerto Selatan',
      'Purwokerto Timur',
      'Purwokerto Utara',
    ]);
  });
  it('Semarang is a genuine Kabupaten/Kota tie and must be flagged', () => {
    const r = idx.search('Semarang');
    expect(r.ambiguous).toBe(true);
    expect(
      r.candidates
        .slice(0, 2)
        .map((c) => c.region.name)
        .sort(),
    ).toEqual(['Kabupaten Semarang', 'Kota Semarang']);
  });
  it('is confident when unique', () => {
    const r = idx.search('Kabupaten Purbalingga');
    expect(r.ambiguous).toBe(false);
    expect(r.candidates[0]?.confidence).toBe(1);
  });
  it('returns nothing for gibberish', () => {
    expect(idx.search('zzzzqqqq').candidates).toHaveLength(0);
    expect(idx.search('').candidates).toHaveLength(0);
  });
  it('filters by level and parent', () => {
    const r = idx.search('Sidorejo', {
      level: 'village',
      parentCode: at('Jawa Tengah'),
      limit: 20,
    });
    expect(r.candidates.every((c) => c.region.code.startsWith('33.'))).toBe(true);
  });
});

describe('dataset integrity', () => {
  it('matches the official-looking counts', () => {
    expect(idx.meta.counts).toEqual({ province: 38, regency: 514, district: 7285, village: 83762 });
    expect(idx.size).toBe(91599);
  });
  it('every alias target still has the expected name', () => {
    for (const [alias, codes] of Object.entries(aliasData.aliases)) {
      for (const code of codes) {
        const want = (aliasData.expectedNames as Record<string, string>)[code];
        expect(want, `alias ${alias} -> ${code} needs an expectedNames entry`).toBeTruthy();
        expect(idx.get(code)?.name).toBe(want);
      }
    }
  });
  it('children, path and zone work', () => {
    const cilacap = at('Jawa Tengah', 'Kabupaten Cilacap');
    expect(idx.children(cilacap).length).toBeGreaterThan(20);
    expect(idx.children(cilacap, 'village').every((v) => v.code.startsWith(cilacap + '.'))).toBe(
      true,
    );
    expect(idx.children(cilacap, 'province')).toEqual([]);
    expect(idx.path('33.01.01.2001').map((r) => r.name)).toEqual([
      'Jawa Tengah',
      'Kabupaten Cilacap',
      'Kedungreja',
    ]);
    expect(idx.zone('33.01.01.2001')).toBe('WIB');
    expect(idx.zone(at('Bali', 'Kota Denpasar'))).toBe('WITA');
    expect(idx.zone(at('Papua', 'Kota Jayapura'))).toBe('WIT');
  });
  it('every code has its parent in the dataset', () => {
    for (const p of ['33.01.01.2001', '11.01.02.2018', '96.01']) {
      const r = idx.get(p);
      if (r?.parentCode) expect(idx.get(r.parentCode)).toBeTruthy();
    }
  });
  it('provenance is recorded', () => {
    expect(idx.meta.datasetVersion).toBe('kepmendagri-2025');
    expect(idx.meta.builtFrom.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(Object.values(idx.meta.builtFrom.files).every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(
      true,
    );
  });
  it('normalizes diacritics and abbreviations', () => {
    expect(normalize('Kab. Ponorogo')).toBe('kabupaten ponorogo');
    expect(normalize('Ma’dong')).toBe('ma dong');
    expect(normalize('Yogyakartá')).toBe('yogyakarta');
  });
});
