import * as z from 'zod/v4';
import { NusaError } from '../core/errors.js';
import { regions, type RegionIndex } from '../domain/regions.js';
import type { BpsProvider, SearchModel } from '../providers/bps/provider.js';
import { defineTool } from './define.js';
import { buildEnvelope, langSchema, resultSchema } from './envelope.js';

const domainSchema = z
  .string()
  .regex(/^\d{4}$/, 'BPS domain id has 4 digits, e.g. 0000 (national) or 3300 (Jawa Tengah).')
  .optional()
  .describe('BPS domain id. 0000 = national. Overrides region_code.');
const regionCodeSchema = z
  .string()
  .regex(/^\d{2}(\.\d{2}(\.\d{2}(\.\d{4})?)?)?$/)
  .optional()
  .describe('Kemendagri code (province or regency used; deeper codes use their regency).');

const bpsLang = (l?: 'id' | 'en') => (l === 'en' ? ('eng' as const) : ('ind' as const));

/** Assumes BPS domain ids equal Kemendagri codes without dots (33 -> 3300, 33.03 -> 3303). */
export function resolveDomain(
  idx: RegionIndex,
  input: { domain?: string; region_code?: string },
): { domain: string; note?: string } {
  if (input.domain) return { domain: input.domain };
  if (!input.region_code) return { domain: '0000' };
  const r = idx.get(input.region_code);
  if (!r) throw new NusaError('not_found', `No region with code ${input.region_code}.`);
  const [a, b] = input.region_code.split('.');
  // BPS and Kemendagri number the Papua provinces differently (for example BPS used 9100 for
  // Papua Barat and 9400 for Papua), and the 2022 splits are unverified. Never guess there.
  if (a !== undefined && Number(a) >= 91 && Number(a) <= 96) {
    throw new NusaError(
      'invalid_input',
      `BPS domain ids for the Papua provinces (region codes 91 to 96) do not follow Kemendagri numbering. Pass the BPS domain id explicitly in "domain" (see the BPS domain list).`,
    );
  }
  const domain = b ? `${a}${b}` : `${a}00`;
  return {
    domain,
    note: `BPS domain ${domain} was derived from region code ${input.region_code} (assumes BPS and Kemendagri numbering match). Pass domain explicitly if results look wrong.`,
  };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const matchesAll = (hay: string, q: string) => {
  const h = norm(hay);
  return norm(q)
    .split(' ')
    .filter(Boolean)
    .every((w) => h.includes(w));
};

const fieldsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));

export function bpsTools(bps: BpsProvider, index: () => RegionIndex = regions) {
  const search = defineTool({
    name: 'nusa_stats_search',
    title: 'Search BPS statistics',
    description:
      'Find official BPS (Badan Pusat Statistik) statistics: strategic indicators (inflasi, kemiskinan...), dynamic-table variables, static tables, publications and press releases. Requires a free BPS API key configured by the user. Use the returned variable id with nusa_stats_get.',
    input: z.object({
      query: z.string().min(1).max(100).describe('Keywords, e.g. "inflasi" or "kemiskinan".'),
      type: z
        .enum(['indicator', 'variable', 'table', 'publication', 'pressrelease'])
        .default('indicator'),
      domain: domainSchema,
      region_code: regionCodeSchema,
      subject_id: z
        .number()
        .int()
        .min(1)
        .max(100000)
        .optional()
        .describe('BPS subject id (type=variable only).'),
      page: z.number().int().min(1).max(1000).default(1),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        type: z.string(),
        domain: z.string(),
        page: z.number(),
        pages: z.number(),
        total: z.number().describe('Total reported by BPS for the unfiltered listing or search.'),
        filteredLocally: z
          .boolean()
          .describe(
            'True when the keyword filter was applied by this server to the fetched pages only.',
          ),
        scannedPages: z.number(),
        results: z.array(
          z.object({
            id: z.union([z.string(), z.number()]).optional(),
            title: z.string(),
            unit: z.string().optional(),
            subject: z.string().optional(),
            value: z.union([z.number(), z.string()]).optional(),
            fields: fieldsSchema.optional(),
          }),
        ),
        truncated: z.boolean(),
        nextPage: z.number().optional(),
      }),
    ),
    handler: async (args) => {
      const { domain, note } = resolveDomain(index(), args);
      const lang = bpsLang(args.lang);
      const warnings: string[] = note ? [note] : [];
      let results: Array<{
        id?: string | number;
        title: string;
        unit?: string;
        subject?: string;
        value?: number | string;
        fields?: Record<string, string | number | boolean | null>;
      }> = [];
      let pages = 1;
      let total = 0;
      let filteredLocally = false;
      let scanned = 0;
      let last = {
        fetchedAt: new Date(),
        cache: 'miss' as 'hit' | 'miss' | 'stale',
        ageSeconds: 0,
      };
      const track = (f: {
        fetchedAt: Date;
        cache: 'hit' | 'miss' | 'stale';
        ageSeconds: number;
      }) => {
        if (f.cache === 'stale' || last.cache !== 'stale') last = f;
      };
      const maxScan = 3;

      if (args.type === 'indicator' || args.type === 'variable') {
        filteredLocally = true;
        for (let p = args.page; p < args.page + maxScan; p++) {
          if (args.type === 'indicator') {
            const f = await bps.indicators({ domain, page: p, lang });
            track(f);
            scanned++;
            pages = f.value.page.pages;
            total = f.value.page.total;
            for (const it of f.value.items) {
              if (matchesAll(`${it.title} ${it.desc ?? ''}`, args.query)) {
                results.push({
                  title: it.title,
                  ...(it.unit ? { unit: it.unit } : {}),
                  ...(it.value !== undefined && it.value !== null ? { value: it.value } : {}),
                  ...(it.data_source ? { subject: it.data_source } : {}),
                });
              }
            }
            if (!f.value.available || p >= pages) break;
          } else {
            const f = await bps.variables({ domain, page: p, lang, subject: args.subject_id });
            track(f);
            scanned++;
            pages = f.value.page.pages;
            total = f.value.page.total;
            for (const v of f.value.items) {
              if (matchesAll(`${v.title} ${v.sub_name ?? ''}`, args.query)) {
                results.push({
                  id: v.var_id,
                  title: v.title,
                  ...(v.unit ? { unit: v.unit } : {}),
                  ...(v.sub_name ? { subject: v.sub_name } : {}),
                });
              }
            }
            if (!f.value.available || p >= pages) break;
          }
        }
        warnings.push(
          `BPS has no keyword filter for ${args.type}s; ${scanned} page(s) starting at ${args.page} were scanned and filtered locally. Use nextPage to continue.`,
        );
      } else {
        const model: SearchModel = args.type === 'table' ? 'tablestatistic' : args.type;
        const f = await bps.search({ domain, model, keyword: args.query, page: args.page, lang });
        track(f);
        scanned = 1;
        pages = f.value.page.pages;
        total = f.value.page.total;
        results = f.value.items.map((row) => {
          const title = (['title', 'judul', 'name', 'nama']
            .map((k) => row[k])
            .find((v) => typeof v === 'string') ??
            Object.values(row).find((v) => typeof v === 'string') ??
            '') as string;
          const id = ['id', 'tbl_id', 'pub_id', 'news_id', 'table_id']
            .map((k) => row[k])
            .find((v) => typeof v === 'string' || typeof v === 'number');
          return { ...(id !== undefined ? { id: id as string | number } : {}), title, fields: row };
        });
        warnings.push(
          'BPS does not document the fields of content search rows; they are passed through as short sanitized values.',
        );
      }
      const nextPage = args.page + scanned <= pages ? args.page + scanned : undefined;
      const id = args.lang !== 'en';
      return {
        structured: {
          ...buildEnvelope({
            terms: bps.terms,
            retrievedAt: last.fetchedAt,
            cache: last.cache,
            cacheAgeSeconds: last.ageSeconds,
            warnings,
          }),
          data: {
            type: args.type,
            domain,
            page: args.page,
            pages,
            total,
            filteredLocally,
            scannedPages: scanned,
            results,
            truncated: nextPage !== undefined,
            ...(nextPage !== undefined ? { nextPage } : {}),
          },
        },
        text: [
          results.length
            ? id
              ? `${results.length} hasil BPS untuk "${args.query}" (${args.type}, domain ${domain}):`
              : `${results.length} BPS results for "${args.query}" (${args.type}, domain ${domain}):`
            : id
              ? `Tidak ada hasil BPS untuk "${args.query}" pada halaman yang dipindai${nextPage ? '; coba halaman berikutnya.' : '.'}`
              : `No BPS results for "${args.query}" in the scanned pages${nextPage ? '; try the next page.' : '.'}`,
          ...results
            .slice(0, 15)
            .map(
              (r) =>
                `- ${r.id !== undefined ? `[${r.id}] ` : ''}${r.title}${r.value !== undefined ? `: ${r.value}${r.unit ? ' ' + r.unit : ''}` : ''}`,
            ),
          bps.terms.attribution,
        ].join('\n'),
      };
    },
  });

  const get = defineTool({
    name: 'nusa_stats_get',
    title: 'Get a BPS dynamic-table variable',
    description:
      'Fetch values of one BPS dynamic-table variable (var id from nusa_stats_search type=variable) for a domain, with units, labels and periods. Without period it uses the most recent period BPS lists. Requires a free BPS API key.',
    input: z.object({
      variable_id: z.number().int().min(1).max(10_000_000),
      domain: domainSchema,
      region_code: regionCodeSchema,
      period_ids: z
        .array(z.number().int().min(0).max(10_000_000))
        .min(1)
        .max(10)
        .optional()
        .describe('BPS th_id values. Default: latest listed period.'),
      limit: z.number().int().min(1).max(200).default(50),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        domain: z.string(),
        variable: z.object({
          id: z.string(),
          label: z.string(),
          unit: z.string().optional(),
          subject: z.string().optional(),
          note: z.string().optional(),
        }),
        periodsUsed: z.array(z.object({ id: z.number(), label: z.string() })),
        availablePeriods: z
          .array(z.object({ id: z.number(), label: z.string() }))
          .describe('Most recent periods BPS lists (up to 10).'),
        areaLabel: z.string().optional(),
        rows: z.array(
          z.object({
            area: z.string().optional(),
            derived: z.string().optional(),
            period: z.string(),
            periodGroup: z.string().optional(),
            value: z.union([z.number(), z.string(), z.null()]),
          }),
        ),
        totalRows: z.number(),
        truncated: z.boolean(),
      }),
    ),
    handler: async (args) => {
      const { domain, note } = resolveDomain(index(), args);
      const lang = bpsLang(args.lang);
      const warnings: string[] = note ? [note] : [];
      const per = await bps.periods({ domain, variableId: args.variable_id, lang });
      const all = per.value.items;
      if (!all.length) {
        throw new NusaError(
          'not_found',
          `BPS lists no periods for variable ${args.variable_id} in domain ${domain}.`,
        );
      }
      const sorted = [...all].sort((a, b) => a.th_id - b.th_id);
      const chosen = args.period_ids
        ? sorted.filter((p) => args.period_ids?.includes(p.th_id))
        : sorted.slice(-1);
      if (!chosen.length) {
        throw new NusaError(
          'not_found',
          'None of the requested period ids exist for this variable. See availablePeriods via a call without period_ids.',
        );
      }
      if (!args.period_ids)
        warnings.push(
          'Latest period chosen as the highest th_id BPS lists (ids increase with time in the documented examples).',
        );
      const d = await bps.data({
        domain,
        variableId: args.variable_id,
        periodIds: chosen.map((p) => p.th_id),
        lang,
      });
      if (!d.value.available || !d.value.variable) {
        throw new NusaError(
          'not_found',
          `BPS returned no data for variable ${args.variable_id} in domain ${domain}.`,
        );
      }
      const rows = d.value.rows.slice(0, args.limit);
      const worstCache =
        per.cache === 'stale' || d.cache === 'stale'
          ? 'stale'
          : per.cache === 'miss' || d.cache === 'miss'
            ? 'miss'
            : 'hit';
      const id = args.lang !== 'en';
      const v = d.value.variable;
      return {
        structured: {
          ...buildEnvelope({
            terms: bps.terms,
            retrievedAt: per.fetchedAt < d.fetchedAt ? per.fetchedAt : d.fetchedAt,
            cache: worstCache,
            cacheAgeSeconds: Math.max(per.ageSeconds, d.ageSeconds),
            warnings,
          }),
          data: {
            domain,
            variable: v,
            periodsUsed: chosen.map((p) => ({ id: p.th_id, label: p.th })),
            availablePeriods: sorted.slice(-10).map((p) => ({ id: p.th_id, label: p.th })),
            ...(d.value.areaLabel ? { areaLabel: d.value.areaLabel } : {}),
            rows,
            totalRows: d.value.totalRows,
            truncated: rows.length < d.value.totalRows,
          },
        },
        text: [
          `${v.label}${v.unit ? ` (${v.unit})` : ''} - domain ${domain}, ${id ? 'periode' : 'period'} ${chosen.map((p) => p.th).join(', ')}:`,
          ...rows
            .slice(0, 20)
            .map(
              (r) =>
                `- ${[r.area, r.derived, r.period].filter(Boolean).join(' | ')}: ${r.value ?? 'n/a'}`,
            ),
          bps.terms.attribution,
        ].join('\n'),
      };
    },
  });

  return [search, get];
}
