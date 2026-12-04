import * as z from 'zod/v4';
import { NusaError } from '../core/errors.js';
import { regions, LEVELS, type Region, type RegionIndex } from '../domain/regions.js';
import { SOURCE_CATALOG } from '../providers/catalog.js';
import { defineTool } from './define.js';
import { buildEnvelope, langSchema, resultSchema } from './envelope.js';

const levelSchema = z.enum(LEVELS as unknown as [string, ...string[]]);
const codeSchema = z
  .string()
  .regex(
    /^\d{2}(\.\d{2}(\.\d{2}(\.\d{4})?)?)?$/,
    'Use a Kemendagri code such as 33, 33.03, 33.03.05 or 33.03.05.1006.',
  )
  .describe('Kemendagri region code, e.g. 33.03 (Kabupaten Purbalingga). Dots required.');

const pathItem = z.object({ code: z.string(), name: z.string(), level: levelSchema });
const regionOut = z.object({
  code: z.string(),
  name: z.string(),
  level: levelSchema,
  path: z.array(pathItem).describe('Ancestors from province down to the parent.'),
  lat: z.number().optional().describe('Decimal degrees. Only available for province and regency.'),
  lon: z.number().optional().describe('Decimal degrees. Only available for province and regency.'),
  capital: z.string().optional(),
  timezone: z.enum(['WIB', 'WITA', 'WIT']).optional(),
});

function describeRegion(idx: RegionIndex, r: Region) {
  const geo = idx.geo(r.code);
  const zone = idx.zone(r.code);
  return {
    code: r.code,
    name: r.name,
    level: r.level,
    path: idx.path(r.code).map((p) => ({ code: p.code, name: p.name, level: p.level })),
    ...(geo?.lat != null && geo.lon != null ? { lat: geo.lat, lon: geo.lon } : {}),
    ...(geo?.capital ? { capital: geo.capital } : {}),
    ...(zone ? { timezone: zone } : {}),
  };
}

function datasetNote(idx: RegionIndex): string[] {
  return [`Dataset ${idx.meta.datasetVersion} (${idx.meta.legalBasis}).`];
}

function line(r: ReturnType<typeof describeRegion>): string {
  const where = r.path.map((p) => p.name).join(' > ');
  return `${r.code} ${r.name} [${r.level}]${where ? ` (${where})` : ''}`;
}

export function regionTools(index: () => RegionIndex = regions) {
  const search = defineTool({
    name: 'nusa_region_search',
    title: 'Search Indonesian administrative regions',
    description:
      'Fuzzy, alias-aware search for Indonesian wilayah (provinsi, kabupaten/kota, kecamatan, desa/kelurahan) by name, e.g. "Jogja", "Kab. Purbalingga", "Purwokerto". Returns official Kemendagri codes, the hierarchy path and a confidence score. Use it first to turn a place name into a code.',
    input: z.object({
      query: z
        .string()
        .min(1)
        .max(100)
        .describe('Place name, abbreviations allowed (Kab., Kec., Kota).'),
      level: levelSchema.optional().describe('Restrict to one administrative level.'),
      parent_code: codeSchema.optional().describe('Only search below this region code.'),
      limit: z.number().int().min(1).max(20).default(5),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        query: z.string(),
        ambiguous: z
          .boolean()
          .describe('True when top candidates are nearly tied. Ask the user which one they mean.'),
        candidates: z.array(regionOut.extend({ confidence: z.number(), matchedBy: z.string() })),
        datasetVersion: z.string(),
      }),
    ),
    handler: async (args) => {
      const idx = index();
      const res = idx.search(args.query, {
        level: args.level as never,
        parentCode: args.parent_code,
        limit: args.limit,
      });
      const candidates = res.candidates.map((c) => ({
        ...describeRegion(idx, c.region),
        confidence: c.confidence,
        matchedBy: c.matchedBy,
      }));
      const warnings = [...datasetNote(idx)];
      if (res.ambiguous)
        warnings.push('Several candidates match equally well; ask the user to choose.');
      if (candidates.length === 0) warnings.push('No region matched this query.');
      const id = args.lang !== 'en';
      const head = candidates.length
        ? id
          ? `Hasil untuk "${args.query}"${res.ambiguous ? ' (ambigu, minta pengguna memilih)' : ''}:`
          : `Results for "${args.query}"${res.ambiguous ? ' (ambiguous, ask the user to choose)' : ''}:`
        : id
          ? `Tidak ada wilayah yang cocok dengan "${args.query}".`
          : `No region matches "${args.query}".`;
      return {
        structured: {
          ...buildEnvelope({ terms: SOURCE_CATALOG.region, cache: 'none', warnings }),
          data: {
            query: args.query,
            ambiguous: res.ambiguous,
            candidates,
            datasetVersion: idx.meta.datasetVersion,
          },
        },
        text: [head, ...candidates.map((c) => `- ${line(c)} confidence ${c.confidence}`)].join(
          '\n',
        ),
      };
    },
  });

  const get = defineTool({
    name: 'nusa_region_get',
    title: 'Get one administrative region by code',
    description:
      'Returns one wilayah by its official Kemendagri code, with hierarchy path, centroid (province/regency only) and time zone (WIB/WITA/WIT).',
    input: z.object({ code: codeSchema, lang: langSchema.optional() }),
    output: resultSchema(z.object({ region: regionOut, datasetVersion: z.string() })),
    handler: async (args) => {
      const idx = index();
      const r = idx.get(args.code);
      if (!r) throw new NusaError('not_found', `No region with code ${args.code} in this dataset.`);
      const region = describeRegion(idx, r);
      return {
        structured: {
          ...buildEnvelope({
            terms: SOURCE_CATALOG.region,
            cache: 'none',
            warnings: datasetNote(idx),
          }),
          data: { region, datasetVersion: idx.meta.datasetVersion },
        },
        text: line(region),
      };
    },
  });

  const children = defineTool({
    name: 'nusa_region_children',
    title: 'List sub-regions of a region',
    description:
      'Lists child wilayah of a region code (e.g. kecamatan of a kabupaten). Use level to jump several levels down (e.g. all desa of a kabupaten). Paginated with limit and cursor.',
    input: z.object({
      code: codeSchema,
      level: levelSchema
        .optional()
        .describe('Target level below the region. Default: direct children.'),
      limit: z.number().int().min(1).max(200).default(50),
      cursor: z.string().max(20).optional().describe('Opaque cursor from a previous result.'),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        parent: pathItem,
        total: z.number(),
        items: z.array(pathItem),
        truncated: z.boolean(),
        nextCursor: z.string().optional(),
      }),
    ),
    handler: async (args) => {
      const idx = index();
      const parent = idx.get(args.code);
      if (!parent)
        throw new NusaError('not_found', `No region with code ${args.code} in this dataset.`);
      const all = idx.children(args.code, args.level as never);
      const offset = args.cursor ? Number.parseInt(args.cursor, 10) : 0;
      if (!Number.isInteger(offset) || offset < 0 || offset > all.length) {
        throw new NusaError('invalid_input', 'Invalid cursor.');
      }
      const page = all.slice(offset, offset + args.limit);
      const next = offset + page.length;
      const truncated = next < all.length;
      const items = page.map((r) => ({ code: r.code, name: r.name, level: r.level }));
      const id = args.lang !== 'en';
      return {
        structured: {
          ...buildEnvelope({
            terms: SOURCE_CATALOG.region,
            cache: 'none',
            warnings: datasetNote(idx),
          }),
          data: {
            parent: { code: parent.code, name: parent.name, level: parent.level },
            total: all.length,
            items,
            truncated,
            ...(truncated ? { nextCursor: String(next) } : {}),
          },
        },
        text: [
          id
            ? `${all.length} wilayah di bawah ${parent.name}${truncated ? ` (menampilkan ${items.length})` : ''}:`
            : `${all.length} regions under ${parent.name}${truncated ? ` (showing ${items.length})` : ''}:`,
          ...items.map((i) => `- ${i.code} ${i.name}`),
        ].join('\n'),
      };
    },
  });

  return [search, get, children];
}
