import * as z from 'zod/v4';
import { NusaError } from '../../core/errors.js';
import { sanitizeText } from '../../core/sanitize.js';

function drift(what: string): never {
  throw new NusaError('upstream_schema_changed', `BPS ${what} response has an unexpected shape.`);
}

const pageInfo = z.object({
  page: z.number().optional(),
  pages: z.number().optional(),
  per_page: z.number().optional(),
  count: z.number().optional(),
  total: z.number().optional(),
});

export interface Page {
  page: number;
  pages: number;
  perPage?: number;
  total: number;
}

export interface Listing<T> {
  available: boolean;
  page: Page;
  items: T[];
}

/** BPS list envelope: data = [pageInfo, [items...]]. */
export function parseListing<T>(json: unknown, item: z.ZodType<T>, what: string): Listing<T> {
  const env = z
    .object({ status: z.string(), 'data-availability': z.string().optional(), data: z.unknown() })
    .safeParse(json);
  if (!env.success) drift(what);
  const available = env.data['data-availability'] === 'available' && env.data.status === 'OK';
  const d = env.data.data;
  if (!available && (!Array.isArray(d) || d.length === 0)) {
    return { available: false, page: { page: 1, pages: 0, total: 0 }, items: [] };
  }
  if (!Array.isArray(d)) drift(what);
  const info = pageInfo.safeParse(d[0]);
  const rows = d[1];
  if (!info.success || !Array.isArray(rows)) {
    // "available" responses must follow the documented tuple; anything else is drift.
    if (available) drift(what);
    return { available: false, page: { page: 1, pages: 0, total: 0 }, items: [] };
  }
  const items: T[] = [];
  for (const r of rows) {
    const p = item.safeParse(r);
    if (!p.success) drift(what);
    items.push(p.data);
  }
  return {
    available,
    page: {
      page: info.data.page ?? 1,
      pages: info.data.pages ?? 1,
      perPage: info.data.per_page,
      total: info.data.total ?? items.length,
    },
    items,
  };
}

const s = (max = 200) => z.string().transform((v) => sanitizeText(v, { maxLength: max }));

export const indicatorItem = z.object({
  title: s(160),
  desc: s(300).nullish(),
  data_source: s(160).nullish(),
  value: z.union([z.number(), z.string(), z.null()]).optional(),
  unit: s(60).nullish(),
});
export type Indicator = z.infer<typeof indicatorItem>;

export const variableItem = z.object({
  var_id: z.number(),
  title: s(300),
  sub_id: z.number().nullish(),
  sub_name: s(120).nullish(),
  unit: s(60).nullish(),
  notes: s(400).nullish(),
});
export type Variable = z.infer<typeof variableItem>;

export const periodItem = z.object({ th_id: z.number(), th: s(40) });
export type Period = z.infer<typeof periodItem>;

/** Content search rows have undocumented fields. Keep only short primitive fields, sanitized. */
export const contentRow = z.record(z.string(), z.unknown()).transform((o) => {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(o).slice(0, 15)) {
    const key = k.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40);
    if (!key) continue;
    if (typeof v === 'string') out[key] = sanitizeText(v, { maxLength: 300 });
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[key] = v;
  }
  return out;
});
export type ContentRow = z.infer<typeof contentRow>;

// ------------------------------------------------------------ data

const labelled = z.object({ val: z.union([z.number(), z.string()]), label: s(200) });

const dataDoc = z.object({
  status: z.string(),
  'data-availability': z.string().optional(),
  var: z
    .array(
      z.object({
        val: z.union([z.number(), z.string()]),
        label: s(300),
        unit: s(60).nullish(),
        subj: s(120).nullish(),
        note: s(400).nullish(),
      }),
    )
    .optional(),
  turvar: z.array(labelled).optional(),
  labelvervar: s(80).optional(),
  vervar: z.array(labelled).optional(),
  tahun: z.array(labelled).optional(),
  turtahun: z.array(labelled).optional(),
  datacontent: z.record(z.string(), z.union([z.number(), z.string(), z.null()])).optional(),
});

export interface DataRow {
  area?: string;
  variable: string;
  derived?: string;
  period: string;
  periodGroup?: string;
  value: number | string | null;
}

export interface DataResult {
  available: boolean;
  variable?: { id: string; label: string; unit?: string; subject?: string; note?: string };
  areaLabel?: string;
  rows: DataRow[];
  totalRows: number;
}

/**
 * Decode `datacontent`. Each key is the concatenation of the ids of
 * vertical variable, variable, derived variable, period, derived period.
 * Instead of guessing field widths, try every label combination and look the key up.
 */
export function parseData(json: unknown): DataResult {
  const p = dataDoc.safeParse(json);
  if (!p.success) drift('data');
  const d = p.data;
  if (d.status !== 'OK' || d['data-availability'] === 'not-available' || !d.datacontent) {
    return { available: false, rows: [], totalRows: 0 };
  }
  const v = d.var?.[0];
  if (!v) drift('data');
  const vervar = d.vervar?.length ? d.vervar : [{ val: '', label: '' }];
  const turvar = d.turvar?.length ? d.turvar : [{ val: '', label: '' }];
  const tahun = d.tahun?.length ? d.tahun : [{ val: '', label: '' }];
  const turtahun = d.turtahun?.length ? d.turtahun : [{ val: '', label: '' }];
  const rows: DataRow[] = [];
  const content = d.datacontent;
  let hits = 0;
  for (const a of vervar)
    for (const t of turvar)
      for (const y of tahun)
        for (const ty of turtahun) {
          const key = `${a.val}${v.val}${t.val}${y.val}${ty.val}`;
          if (Object.prototype.hasOwnProperty.call(content, key)) {
            hits++;
            const raw = content[key];
            const value =
              typeof raw === 'string' && raw.trim() !== '' && !Number.isNaN(Number(raw))
                ? Number(raw)
                : (raw ?? null);
            rows.push({
              ...(a.label ? { area: a.label } : {}),
              variable: v.label,
              ...(t.label ? { derived: t.label } : {}),
              period: y.label,
              ...(ty.label ? { periodGroup: ty.label } : {}),
              value,
            });
          }
        }
  // If we cannot account for the cells, the key layout changed: say so rather than return partial data.
  if (hits !== Object.keys(content).length) drift('data');
  return {
    available: true,
    variable: {
      id: String(v.val),
      label: v.label,
      ...(v.unit ? { unit: v.unit } : {}),
      ...(v.subj ? { subject: v.subj } : {}),
      ...(v.note ? { note: v.note } : {}),
    },
    ...(d.labelvervar ? { areaLabel: d.labelvervar } : {}),
    rows,
    totalRows: rows.length,
  };
}
