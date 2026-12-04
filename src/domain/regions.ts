import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import aliasData from '../data/aliases.json' with { type: 'json' };
import { sanitizeText } from '../core/sanitize.js';

export type RegionLevel = 'province' | 'regency' | 'district' | 'village';
export const LEVELS: readonly RegionLevel[] = ['province', 'regency', 'district', 'village'];
const LEVEL_BY_DEPTH: Record<number, RegionLevel> = {
  1: 'province',
  2: 'regency',
  3: 'district',
  4: 'village',
};

export interface Region {
  code: string;
  name: string;
  level: RegionLevel;
  parentCode?: string;
}

export interface RegionGeo {
  capital: string | null;
  lat: number | null;
  lon: number | null;
  tz: number | null;
}

export interface DatasetMeta {
  datasetVersion: string;
  legalBasis: string;
  builtFrom: { repo: string; commit: string; files: Record<string, string>; note: string };
  counts: Record<RegionLevel, number>;
  geo: Record<string, RegionGeo>;
}

export interface Candidate {
  region: Region;
  /** 0..1. Lowered when several candidates tie. */
  confidence: number;
  score: number;
  matchedBy: 'exact' | 'alias' | 'prefix' | 'fuzzy' | 'context';
}

export interface SearchOptions {
  level?: RegionLevel;
  parentCode?: string;
  limit?: number;
}

export interface SearchResult {
  candidates: Candidate[];
  /** True when the top candidates are nearly tied: ask the user to disambiguate. */
  ambiguous: boolean;
}

// ---------------------------------------------------------------- normalization

const TYPE_WORDS = new Set(['kabupaten', 'kota', 'kecamatan', 'kelurahan', 'desa', 'provinsi']);
const ABBREV: Record<string, string> = {
  kab: 'kabupaten',
  kec: 'kecamatan',
  kel: 'kelurahan',
  prov: 'provinsi',
  ds: 'desa',
};
const REGENCY_PREFIXES = ['kabupaten administrasi', 'kota administrasi', 'kabupaten', 'kota'];

const PLAIN = /^[A-Za-z0-9 .,'()/-]*$/;
export function normalize(input: string): string {
  const folded = PLAIN.test(input) ? input : input.normalize('NFKD').replace(/\p{M}+/gu, '');
  return folded
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((t) => ABBREV[t] ?? t)
    .join(' ');
}

interface Row {
  region: Region;
  full: string; // normalized full name
  core: string; // normalized name without regency type prefix
  type?: 'kabupaten' | 'kota';
  depth: number;
}

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const d = levenshtein(a, b);
  return 1 - d / Math.max(a.length, b.length);
}

function levenshtein(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return Math.max(a.length, b.length);
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j] ?? 0;
      prev[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + 1,
        diag + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1),
      );
      diag = tmp;
    }
  }
  return prev[b.length] ?? 0;
}

function trigrams(s: string): string[] {
  const p = `  ${s} `;
  const out: string[] = [];
  for (let i = 0; i + 3 <= p.length; i++) out.push(p.slice(i, i + 3));
  return out;
}

// ---------------------------------------------------------------- index

const LEVEL_BONUS: Record<RegionLevel, number> = {
  province: 0.03,
  regency: 0.025,
  district: 0.012,
  village: 0,
};

export class RegionIndex {
  private readonly rows: Row[] = [];
  private readonly byCode = new Map<string, Row>();
  private readonly childrenOf = new Map<string, Row[]>();
  private readonly byToken = new Map<string, number[]>();
  private readonly byTrigram = new Map<string, number[]>();
  private readonly aliases = new Map<string, string[]>();
  readonly meta: DatasetMeta;

  constructor(tsv: string, meta: DatasetMeta) {
    this.meta = meta;
    for (const line of tsv.split('\n')) {
      if (!line) continue;
      const tab = line.indexOf('\t');
      const code = line.slice(0, tab);
      const raw = line.slice(tab + 1);
      const name = PLAIN.test(raw) ? raw : sanitizeText(raw, { maxLength: 120 });
      const depth = code.split('.').length;
      const level = LEVEL_BY_DEPTH[depth];
      if (!level) continue;
      const region: Region = {
        code,
        name,
        level,
        ...(depth > 1 ? { parentCode: code.split('.').slice(0, -1).join('.') } : {}),
      };
      const full = normalize(name);
      let core = full;
      let type: Row['type'];
      if (level === 'regency') {
        for (const p of REGENCY_PREFIXES) {
          if (full.startsWith(p + ' ')) {
            core = full.slice(p.length + 1);
            type = p.startsWith('kabupaten') ? 'kabupaten' : 'kota';
            break;
          }
        }
      }
      const row: Row = { region, full, core, type, depth };
      const idx = this.rows.push(row) - 1;
      this.byCode.set(code, row);
      if (region.parentCode) {
        const list = this.childrenOf.get(region.parentCode) ?? [];
        list.push(row);
        this.childrenOf.set(region.parentCode, list);
      }
      for (const tok of new Set(core.split(' '))) {
        const l = this.byToken.get(tok) ?? [];
        l.push(idx);
        this.byToken.set(tok, l);
      }
    }
    for (const [k, v] of Object.entries(aliasData.aliases)) {
      this.aliases.set(normalize(k), v);
    }
  }

  static loadBundled(): RegionIndex {
    const dir = new URL('../../data/', import.meta.url);
    const tsv = gunzipSync(readFileSync(new URL('regions.tsv.gz', dir))).toString('utf8');
    const meta = JSON.parse(readFileSync(new URL('regions.meta.json', dir), 'utf8')) as DatasetMeta;
    return new RegionIndex(tsv, meta);
  }

  get size(): number {
    return this.rows.length;
  }

  get(code: string): Region | undefined {
    return this.byCode.get(code)?.region;
  }

  provinces(): Region[] {
    return this.rows.filter((r) => r.depth === 1).map((r) => r.region);
  }

  geo(code: string): RegionGeo | undefined {
    return this.meta.geo[code];
  }

  /** Ancestors from province down to (excluding) the region itself. */
  path(code: string): Region[] {
    const out: Region[] = [];
    let cur = this.byCode.get(code)?.region;
    while (cur?.parentCode) {
      const p = this.byCode.get(cur.parentCode)?.region;
      if (!p) break;
      out.unshift(p);
      cur = p;
    }
    return out;
  }

  /** IANA-free timezone label from province/regency data: WIB (7), WITA (8), WIT (9). */
  zone(code: string): 'WIB' | 'WITA' | 'WIT' | undefined {
    const parts = code.split('.');
    for (let n = Math.min(parts.length, 2); n >= 1; n--) {
      const tz = this.meta.geo[parts.slice(0, n).join('.')]?.tz;
      if (tz === 7) return 'WIB';
      if (tz === 8) return 'WITA';
      if (tz === 9) return 'WIT';
    }
    return undefined;
  }

  children(code: string, level?: RegionLevel): Region[] {
    const base = this.byCode.get(code);
    if (!base) return [];
    if (!level) return (this.childrenOf.get(code) ?? []).map((r) => r.region);
    const targetDepth = LEVELS.indexOf(level) + 1;
    if (targetDepth <= base.depth) return [];
    let frontier: Row[] = [base];
    for (let d = base.depth; d < targetDepth; d++) {
      frontier = frontier.flatMap((r) => this.childrenOf.get(r.region.code) ?? []);
    }
    return frontier.map((r) => r.region);
  }

  // -------------------------------------------------------------- search

  search(rawQuery: string, opts: SearchOptions = {}): SearchResult {
    const limit = Math.min(Math.max(opts.limit ?? 5, 1), 20);
    const q = normalize(rawQuery.slice(0, 200));
    if (!q) return { candidates: [], ambiguous: false };
    const tokens = q.split(' ');
    const hintLevel =
      tokens.includes('kabupaten') || tokens.includes('kota')
        ? 'regency'
        : tokens.includes('kecamatan')
          ? 'district'
          : tokens.includes('kelurahan') || tokens.includes('desa')
            ? 'village'
            : tokens.includes('provinsi')
              ? 'province'
              : undefined;
    const typeHint = tokens.includes('kabupaten')
      ? 'kabupaten'
      : tokens.includes('kota')
        ? 'kota'
        : undefined;

    const scored = new Map<number, { score: number; by: Candidate['matchedBy'] }>();
    const bump = (idx: number, score: number, by: Candidate['matchedBy']) => {
      const cur = scored.get(idx);
      if (!cur || score > cur.score) scored.set(idx, { score, by });
    };

    // 1. aliases (whole query only)
    const aliasCodes = this.aliases.get(q);
    if (aliasCodes) {
      for (const code of aliasCodes) {
        const row = this.byCode.get(code);
        if (row) bump(this.rows.indexOf(row), 1.05, 'alias');
      }
    }

    // 2. interpretations of the query: name part + optional context (ancestor) part
    const interps: Array<{ name: string; ctx: string[] }> = [{ name: q, ctx: [] }];
    const bare = tokens.filter((t) => !TYPE_WORDS.has(t));
    if (bare.length && bare.length !== tokens.length)
      interps.push({ name: bare.join(' '), ctx: [] });
    for (let i = 1; i < bare.length; i++) {
      interps.push({ name: bare.slice(0, i).join(' '), ctx: bare.slice(i) });
      interps.push({ name: bare.slice(i).join(' '), ctx: bare.slice(0, i) });
    }

    const runInterps = (fuzzy: boolean) => {
      for (const it of interps) {
        for (const idx of this.candidateIdx(it.name, fuzzy)) {
          const row = this.rows[idx];
          if (!row) continue;
          let s = Math.max(this.nameScore(it.name, row.core), this.nameScore(it.name, row.full));
          if (s < 0.8) continue;
          let by: Candidate['matchedBy'] = s === 1 ? 'exact' : s >= 0.9 ? 'prefix' : 'fuzzy';
          if (it.ctx.length) {
            // The name part must match exactly; context only narrows, never boosts.
            if (s < 1 || !this.contextMatches(row, it.ctx)) continue;
            s = 0.97;
            by = 'context';
          }
          if (it.name !== q && !it.ctx.length) s -= 0.01; // type words were dropped
          bump(idx, s, by);
        }
      }
    };
    runInterps(false);
    // Typo tolerance (trigram index) only when no strong match was found.
    if (![...scored.values()].some((v) => v.score >= 0.9)) runInterps(true);

    // 3. filter and rank
    const out: Array<{ idx: number; raw: number; score: number; by: Candidate['matchedBy'] }> = [];
    for (const [idx, v] of scored) {
      const row = this.rows[idx];
      if (!row) continue;
      const wanted = opts.level ?? hintLevel;
      if (opts.level && row.region.level !== opts.level) continue;
      if (opts.parentCode && !row.region.code.startsWith(opts.parentCode + '.')) continue;
      let s = v.score;
      if (wanted && row.region.level === wanted) s += 0.05;
      if (typeHint && row.type === typeHint) s += 0.02;
      if (typeHint && row.type && row.type !== typeHint) s -= 0.02;
      s += LEVEL_BONUS[row.region.level];
      out.push({ idx, raw: v.score, score: s, by: v.by });
    }
    out.sort(
      (a, b) =>
        b.score - a.score ||
        (this.rows[a.idx]?.depth ?? 0) - (this.rows[b.idx]?.depth ?? 0) ||
        (this.rows[a.idx]?.region.code ?? '').localeCompare(this.rows[b.idx]?.region.code ?? ''),
    );

    // A candidate is "contested" when another candidate of the same level is almost as good.
    const contested = (i: number): boolean => {
      const me = out[i];
      const meRow = me && this.rows[me.idx];
      if (!me || !meRow) return false;
      return out.some((o, j) => {
        const r = this.rows[o.idx];
        return (
          j !== i && r?.region.level === meRow.region.level && Math.abs(o.score - me.score) < 0.012
        );
      });
    };
    const candidates: Candidate[] = out.slice(0, limit).map((o, i) => {
      const row = this.rows[o.idx] as Row;
      const conf = Math.min(1, o.raw) * (contested(i) ? 0.6 : 1);
      return {
        region: row.region,
        score: Math.round(o.score * 1000) / 1000,
        confidence: Math.round(conf * 100) / 100,
        matchedBy: o.by,
      };
    });
    return { candidates, ambiguous: out.length > 0 && contested(0) };
  }

  private nameScore(query: string, name: string): number {
    if (query === name) return 1;
    if (name.startsWith(query + ' ') || name.endsWith(' ' + query)) return 0.9;
    if (query.startsWith(name + ' ')) return 0.8;
    const sim = similarity(query, name);
    return sim >= 0.85 ? sim * 0.95 : 0;
  }

  private contextMatches(row: Row, ctx: string[]): boolean {
    const ancestors = this.path(row.region.code).map((r) => normalize(r.name));
    const hay = new Set(ancestors.flatMap((a) => a.split(' ')));
    return ctx.every(
      (t) =>
        TYPE_WORDS.has(t) ||
        hay.has(t) ||
        (t.length >= 5 && [...hay].some((h) => similarity(h, t) >= 0.85)),
    );
  }

  private trigramsReady = false;
  private buildTrigrams(): void {
    if (this.trigramsReady) return;
    this.rows.forEach((row, idx) => {
      for (const tg of new Set(trigrams(row.core))) {
        const l = this.byTrigram.get(tg) ?? [];
        l.push(idx);
        this.byTrigram.set(tg, l);
      }
    });
    this.trigramsReady = true;
  }

  private candidateIdx(name: string, fuzzy: boolean): Set<number> {
    const out = new Set<number>();
    for (const tok of name.split(' ')) {
      for (const i of this.byToken.get(tok) ?? []) out.add(i);
    }
    if (!fuzzy) return out;
    this.buildTrigrams();
    const counts = new Map<number, number>();
    const tgs = [...new Set(trigrams(name))];
    for (const tg of tgs) {
      for (const i of this.byTrigram.get(tg) ?? []) counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    const need = Math.max(2, Math.ceil(tgs.length * 0.5));
    for (const [i, c] of counts) if (c >= need) out.add(i);
    return out;
  }
}

let shared: RegionIndex | undefined;
export function regions(): RegionIndex {
  shared ??= RegionIndex.loadBundled();
  return shared;
}
