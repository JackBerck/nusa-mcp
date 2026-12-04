import * as z from 'zod/v4';
import type { CacheState } from '../core/cache.js';
import { NusaError } from '../core/errors.js';
import { haversineKm } from '../core/time.js';
import { regions, type Region, type RegionIndex } from '../domain/regions.js';
import type { BmkgProvider, Fetched } from '../providers/bmkg/provider.js';
import type { Quake } from '../providers/bmkg/parse.js';
import { defineTool } from './define.js';
import { buildEnvelope, langSchema, resultSchema } from './envelope.js';

const WORST: CacheState[] = ['stale', 'miss', 'hit'];
function worst(states: CacheState[]): CacheState {
  return WORST.find((s) => states.includes(s)) ?? 'hit';
}

const quakeOut = z.object({
  timeUtc: z.string(),
  localTime: z.string().describe('ISO 8601 with offset in the zone below.'),
  zone: z.enum(['WIB', 'WITA', 'WIT']),
  magnitude: z.number().describe('Magnitude as published by BMKG.'),
  depthKm: z.number(),
  lat: z.number().describe('Decimal degrees, negative = south.'),
  lon: z.number().describe('Decimal degrees, negative = west.'),
  region: z.string().describe('BMKG location text. Untrusted, sanitized.'),
  potential: z.string().optional(),
  felt: z.string().optional(),
  shakemapUrl: z
    .string()
    .optional()
    .describe('Link to BMKG shakemap image. Not downloaded by this server.'),
});

function quakeLine(q: Quake, id: boolean, extra = ''): string {
  const t = q.localTime.slice(0, 16).replace('T', ' ');
  return id
    ? `M${q.magnitude}, kedalaman ${q.depthKm} km, ${t} ${q.zone}, ${q.region}${extra}`
    : `M${q.magnitude}, depth ${q.depthKm} km, ${t} ${q.zone}, ${q.region}${extra}`;
}

export function earthquakeTools(bmkg: BmkgProvider) {
  const latest = defineTool({
    name: 'nusa_earthquake_latest',
    title: 'Latest earthquakes from BMKG',
    description:
      'Gempa bumi from BMKG: the single latest event, the recent M5.0+ list, or the recent felt (dirasakan) list. Lists are short recent windows, not a historical catalog.',
    input: z.object({
      kind: z.enum(['latest', 'm5plus', 'felt']).default('latest'),
      limit: z.number().int().min(1).max(15).default(5),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        kind: z.string(),
        items: z.array(quakeOut),
        total: z.number(),
        truncated: z.boolean(),
      }),
    ),
    handler: async (args) => {
      const f = await bmkg.earthquakes(args.kind);
      const items = f.value.slice(0, args.limit);
      const id = args.lang !== 'en';
      return {
        structured: {
          ...buildEnvelope({
            terms: bmkg.terms,
            retrievedAt: f.fetchedAt,
            cache: f.cache,
            cacheAgeSeconds: f.ageSeconds,
          }),
          data: {
            kind: args.kind,
            items,
            total: f.value.length,
            truncated: items.length < f.value.length,
          },
        },
        text: [
          id ? `Gempa (${args.kind}), sumber BMKG:` : `Earthquakes (${args.kind}), source BMKG:`,
          ...items.map((q) => `- ${quakeLine(q, id)}`),
          bmkg.terms.attribution,
        ].join('\n'),
      };
    },
  });

  const nearby = defineTool({
    name: 'nusa_earthquake_nearby',
    title: 'Earthquakes near a point (derived)',
    description:
      'Gempa within a radius of a coordinate, computed locally (haversine) from the BMKG latest, M5+ and felt lists. Derived result: those lists are short recent windows, so an empty result does not prove no earthquake occurred.',
    input: z.object({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      radius_km: z.number().min(1).max(2000).default(300),
      since: z.iso
        .datetime({ offset: true })
        .optional()
        .describe('ISO 8601 with offset; older events are dropped.'),
      limit: z.number().int().min(1).max(30).default(10),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        center: z.object({ lat: z.number(), lon: z.number() }),
        radiusKm: z.number(),
        items: z.array(quakeOut.extend({ distanceKm: z.number() })),
        total: z.number(),
        truncated: z.boolean(),
      }),
    ),
    handler: async (args) => {
      const fetched = await Promise.all([
        bmkg.earthquakes('latest'),
        bmkg.earthquakes('m5plus'),
        bmkg.earthquakes('felt'),
      ]);
      const since = args.since ? new Date(args.since).getTime() : undefined;
      const seen = new Set<string>();
      const hits: Array<Quake & { distanceKm: number }> = [];
      for (const q of fetched.flatMap((f) => f.value)) {
        const key = `${q.timeUtc}|${q.lat}|${q.lon}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (since !== undefined && new Date(q.timeUtc).getTime() < since) continue;
        const d = haversineKm(args.lat, args.lon, q.lat, q.lon);
        if (d <= args.radius_km) hits.push({ ...q, distanceKm: Math.round(d * 10) / 10 });
      }
      hits.sort((a, b) => a.distanceKm - b.distanceKm);
      const items = hits.slice(0, args.limit);
      const oldest = fetched.reduce((a, b) => (a.fetchedAt < b.fetchedAt ? a : b));
      const id = args.lang !== 'en';
      return {
        structured: {
          ...buildEnvelope({
            terms: bmkg.terms,
            retrievedAt: oldest.fetchedAt,
            cache: worst(fetched.map((f) => f.cache)),
            cacheAgeSeconds: Math.max(...fetched.map((f) => f.ageSeconds)),
            derived: true,
            warnings: [
              'Derived locally from BMKG recent lists (latest, M5+, felt). An empty result is not proof of no earthquake.',
            ],
          }),
          data: {
            center: { lat: args.lat, lon: args.lon },
            radiusKm: args.radius_km,
            items,
            total: hits.length,
            truncated: items.length < hits.length,
          },
        },
        text: [
          items.length
            ? id
              ? `${hits.length} gempa dalam ${args.radius_km} km (hasil turunan dari daftar BMKG terbaru):`
              : `${hits.length} earthquakes within ${args.radius_km} km (derived from BMKG recent lists):`
            : id
              ? `Tidak ada gempa dalam ${args.radius_km} km pada daftar terbaru BMKG (bukan bukti tidak ada gempa).`
              : `No earthquakes within ${args.radius_km} km in BMKG recent lists (not proof of none).`,
          ...items.map((q) => `- ${q.distanceKm} km: ${quakeLine(q, id)}`),
          bmkg.terms.attribution,
        ].join('\n'),
      };
    },
  });
  return [latest, nearby];
}

// ---------------------------------------------------------------- weather

const slotOut = z.object({
  timeUtc: z.string(),
  localTime: z.string(),
  temperatureC: z.number().optional(),
  humidityPct: z.number().optional(),
  cloudCoverPct: z.number().optional(),
  tp: z
    .number()
    .optional()
    .describe('BMKG field tp (precipitation). Unit not documented by BMKG; passed through.'),
  windSpeedKmh: z.number().optional().describe('km/h, as BMKG documents (km/jam).'),
  windFrom: z.string().optional(),
  windFromDeg: z.number().optional(),
  weatherCode: z.number().optional(),
  descriptionId: z.string().optional(),
  descriptionEn: z.string().optional(),
  visibility: z.string().optional(),
});

const resolvedOut = z.object({
  adm4: z.string(),
  name: z.string(),
  level: z.string(),
  path: z.array(z.string()),
  confidence: z.number(),
  approximation: z.string().optional(),
});

const altOut = z.object({
  code: z.string(),
  name: z.string(),
  level: z.string(),
  path: z.array(z.string()),
});

interface Resolution {
  village: Region;
  asked: Region;
  confidence: number;
  ambiguous: boolean;
  approximation?: string;
  alternatives: Region[];
}

/** Turn a place name or code into a village (adm4), the only level BMKG forecasts support. */
export function resolveForecastTarget(
  idx: RegionIndex,
  input: { place?: string; region_code?: string },
): Resolution {
  let asked: Region | undefined;
  let confidence = 1;
  let ambiguous = false;
  let alternatives: Region[] = [];
  if (input.region_code) {
    asked = idx.get(input.region_code);
    if (!asked) throw new NusaError('not_found', `No region with code ${input.region_code}.`);
  } else if (input.place) {
    const res = idx.search(input.place, { limit: 8 });
    const c = res.candidates;
    if (!c.length) throw new NusaError('not_found', `No region matches "${input.place}".`);
    // Prefer the best candidate at district/village level when the top hit is a whole regency/province
    // that has a same-named kecamatan or desa (e.g. "Purbalingga").
    const top = c[0];
    const lower = c.find((x) => x.region.level === 'district' || x.region.level === 'village');
    const pick =
      top &&
      (top.region.level === 'province' || top.region.level === 'regency') &&
      lower &&
      lower.score >= top.score - 0.06
        ? lower
        : top;
    asked = pick?.region;
    confidence = pick?.confidence ?? 0;
    ambiguous = res.ambiguous;
    alternatives = c
      .filter((x) => x.region.code !== asked?.code)
      .map((x) => x.region)
      .slice(0, 5);
  }
  if (!asked) throw new NusaError('invalid_input', 'Provide place or region_code.');
  if (asked.level === 'village')
    return { village: asked, asked, confidence, ambiguous, alternatives };
  if (asked.level === 'district') {
    const villages = idx.children(asked.code);
    // Prefer a kelurahan (code segment starts with 1), usually the urban centre.
    const rep = villages.find((v) => v.code.split('.')[3]?.startsWith('1')) ?? villages[0];
    if (!rep)
      throw new NusaError('not_found', `District ${asked.name} has no villages in the dataset.`);
    return {
      village: rep,
      asked,
      confidence,
      ambiguous,
      approximation: `BMKG forecasts are per desa/kelurahan. Used ${rep.name} as a representative village of kecamatan ${asked.name}.`,
      alternatives,
    };
  }
  const kids = idx.children(asked.code, 'district').slice(0, 10);
  throw new NusaError(
    'ambiguous',
    `${asked.name} is a ${asked.level}; BMKG forecasts need a kecamatan or desa. Candidates: ${kids.map((k) => `${k.name} (${k.code})`).join(', ')}.`,
  );
}

export function weatherTools(bmkg: BmkgProvider, index: () => RegionIndex = regions) {
  const forecast = defineTool({
    name: 'nusa_weather_forecast',
    title: 'Weather forecast for a place',
    description:
      'Prakiraan cuaca (3-day, 3-hourly) from BMKG for a place name or a Kemendagri region code. BMKG forecasts exist per desa/kelurahan; a kecamatan name is approximated by one of its villages and flagged. Coordinates are not supported because the open dataset has no village centroids.',
    input: z
      .object({
        place: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe('Place name, e.g. "Purwokerto Timur" or "Tambakreja Kedungreja".'),
        region_code: z
          .string()
          .regex(/^\d{2}(\.\d{2}(\.\d{2}(\.\d{4})?)?)?$/)
          .optional()
          .describe('Kemendagri code from nusa_region_search. Village (adm4) codes are exact.'),
        days: z.number().int().min(1).max(3).default(3),
        lang: langSchema.optional(),
      })
      .refine((v) => !!v.place !== !!v.region_code, 'Provide exactly one of place or region_code.'),
    output: resultSchema(
      z.object({
        resolvedLocation: resolvedOut,
        alternatives: z.array(altOut),
        ambiguous: z.boolean(),
        bmkgLocation: z.object({
          province: z.string().optional(),
          regency: z.string().optional(),
          district: z.string().optional(),
          village: z.string().optional(),
          lat: z.number().optional(),
          lon: z.number().optional(),
          utcOffset: z.string(),
          zone: z.enum(['WIB', 'WITA', 'WIT']).optional(),
        }),
        days: z.array(z.array(slotOut)),
      }),
    ),
    handler: async (args) => {
      const idx = index();
      const r = resolveForecastTarget(idx, args);
      const f = await bmkg.forecast(r.village.code);
      const days = f.value.days.slice(0, args.days);
      const path = (c: Region) => idx.path(c.code).map((p) => p.name);
      const warnings = [
        ...f.value.warnings,
        'Wind speed is in km/h; the tp field has no documented unit.',
      ];
      if (r.approximation) warnings.push(r.approximation);
      if (r.ambiguous)
        warnings.push(
          'The place name is ambiguous; confirm the location with the user (see alternatives).',
        );
      const id = args.lang !== 'en';
      const loc = f.value.location;
      const header = id
        ? `Prakiraan cuaca ${r.village.name}, ${loc.district ?? ''}, ${loc.regency ?? ''} (${loc.zone ?? loc.offset}):`
        : `Weather forecast ${r.village.name}, ${loc.district ?? ''}, ${loc.regency ?? ''} (${loc.zone ?? loc.offset}):`;
      const lines = days.flatMap((day) =>
        day.map(
          (s) =>
            `- ${s.localTime.slice(5, 16).replace('T', ' ')} ${(id ? s.descriptionId : s.descriptionEn) ?? ''}, ${s.temperatureC ?? '?'}°C, ${s.humidityPct ?? '?'}%, ${s.windSpeedKmh ?? '?'} km/h`,
        ),
      );
      return {
        structured: {
          ...buildEnvelope({
            terms: bmkg.terms,
            retrievedAt: f.fetchedAt,
            dataAsOf: f.value.analysisTimeUtc,
            cache: f.cache,
            cacheAgeSeconds: f.ageSeconds,
            warnings,
          }),
          data: {
            resolvedLocation: {
              adm4: r.village.code,
              name: r.village.name,
              level: r.village.level,
              path: path(r.village),
              confidence: r.confidence,
              ...(r.approximation ? { approximation: r.approximation } : {}),
            },
            alternatives: r.alternatives.map((a) => ({
              code: a.code,
              name: a.name,
              level: a.level,
              path: path(a),
            })),
            ambiguous: r.ambiguous,
            bmkgLocation: {
              province: loc.province,
              regency: loc.regency,
              district: loc.district,
              village: loc.village,
              lat: loc.lat,
              lon: loc.lon,
              utcOffset: loc.offset,
              zone: loc.zone,
            },
            days,
          },
        },
        text: [header, ...lines, bmkg.terms.attribution].join('\n'),
      };
    },
  });

  const warningsTool = defineTool({
    name: 'nusa_weather_warnings',
    title: 'Active weather warnings (nowcast)',
    description:
      'Peringatan dini cuaca (nowcast, CAP) from BMKG, optionally filtered by province or a Kemendagri region code. Matching below province level is by kecamatan name found in the alert text.',
    input: z.object({
      region_code: z
        .string()
        .regex(/^\d{2}(\.\d{2}(\.\d{2}(\.\d{4})?)?)?$/)
        .optional(),
      province: z
        .string()
        .min(2)
        .max(60)
        .optional()
        .describe('Province name or alias, e.g. "Jateng".'),
      limit: z.number().int().min(1).max(15).default(8),
      lang: langSchema.optional(),
    }),
    output: resultSchema(
      z.object({
        filter: z.object({ province: z.string().optional(), district: z.string().optional() }),
        activeTotal: z.number(),
        items: z.array(
          z.object({
            title: z.string(),
            summary: z.string().describe('BMKG alert text. Untrusted, sanitized, capped.'),
            published: z.string().optional(),
            capUrl: z.string(),
            event: z.string().optional(),
            urgency: z.string().optional(),
            severity: z.string().optional(),
            certainty: z.string().optional(),
            effective: z.string().optional(),
            expires: z.string().optional(),
            mentionsDistrict: z.boolean().optional(),
          }),
        ),
        truncated: z.boolean(),
      }),
    ),
    handler: async (args) => {
      const idx = index();
      let provinceName: string | undefined;
      let districtName: string | undefined;
      if (args.region_code) {
        const r = idx.get(args.region_code);
        if (!r) throw new NusaError('not_found', `No region with code ${args.region_code}.`);
        const prov = idx.get(args.region_code.split('.')[0] as string);
        provinceName = prov?.name;
        if (r.level === 'district' || r.level === 'village') {
          districtName =
            r.level === 'district'
              ? r.name
              : idx.get(args.region_code.split('.').slice(0, 3).join('.'))?.name;
        }
      } else if (args.province) {
        const hit = idx.search(args.province, { level: 'province', limit: 1 }).candidates[0];
        if (!hit) throw new NusaError('not_found', `No province matches "${args.province}".`);
        provinceName = hit.region.name;
      }
      const f = await bmkg.nowcast();
      const norm = (s: string) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
      const matches = f.value.items.filter((i) => {
        if (!provinceName) return true;
        const p = norm(provinceName);
        const t = norm(i.provinceText ?? '');
        return (
          t === p ||
          t.endsWith(p) ||
          p.endsWith(t) ||
          (p.includes('jakarta') && t.includes('jakarta')) ||
          (p.includes('yogyakarta') && t.includes('yogyakarta'))
        );
      });
      const shown = matches.slice(0, args.limit);
      const details = await Promise.all(
        shown.map(async (it) => {
          try {
            return (await bmkg.capDetail(it)).value;
          } catch {
            return undefined; // detail is optional; the RSS entry stays usable
          }
        }),
      );
      const items = shown.map((it, i) => {
        const d = details[i];
        const mentions = districtName
          ? norm(it.description).includes(norm(districtName))
          : undefined;
        return {
          title: it.title,
          summary: it.description,
          published: it.published,
          capUrl: it.capUrl,
          event: d?.event,
          urgency: d?.urgency,
          severity: d?.severity,
          certainty: d?.certainty,
          effective: d?.effective,
          expires: d?.expires,
          ...(mentions !== undefined ? { mentionsDistrict: mentions } : {}),
        };
      });
      const warnings: string[] = [];
      if (details.some((d) => d === undefined))
        warnings.push('Some CAP details could not be loaded; RSS summary shown instead.');
      if (districtName)
        warnings.push(
          'District filtering is by name in the alert text, not by polygon. Treat "mentionsDistrict: false" as unconfirmed.',
        );
      const id = args.lang !== 'en';
      return {
        structured: {
          ...buildEnvelope({
            terms: bmkg.terms,
            retrievedAt: f.fetchedAt,
            dataAsOf: f.value.builtAt,
            cache: f.cache,
            cacheAgeSeconds: f.ageSeconds,
            warnings,
          }),
          data: {
            filter: { province: provinceName, district: districtName },
            activeTotal: matches.length,
            items,
            truncated: items.length < matches.length,
          },
        },
        text: [
          items.length
            ? id
              ? `${matches.length} peringatan dini cuaca aktif${provinceName ? ` untuk ${provinceName}` : ''}:`
              : `${matches.length} active weather warnings${provinceName ? ` for ${provinceName}` : ''}:`
            : id
              ? `Tidak ada peringatan dini cuaca aktif${provinceName ? ` untuk ${provinceName}` : ''} pada feed BMKG saat ini.`
              : `No active weather warnings${provinceName ? ` for ${provinceName}` : ''} in the BMKG feed right now.`,
          ...items.map((i) => `- ${i.title}${i.expires ? ` (until ${i.expires})` : ''}`),
          bmkg.terms.attribution,
        ].join('\n'),
      };
    },
  });
  return [forecast, warningsTool];
}

export type { Fetched };
