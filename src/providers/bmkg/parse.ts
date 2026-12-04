import { XMLParser } from 'fast-xml-parser';
import * as z from 'zod/v4';
import { NusaError } from '../../core/errors.js';
import { sanitizeText } from '../../core/sanitize.js';
import {
  ZONE_OFFSET_MIN,
  parseOffset,
  parseUtcLoose,
  toOffsetIso,
  zoneFromOffsetMinutes,
  type Zone,
} from '../../core/time.js';

function drift(what: string): never {
  throw new NusaError('upstream_schema_changed', `BMKG ${what} response has an unexpected shape.`);
}

// ------------------------------------------------------------ earthquakes

const quakeRaw = z.object({
  DateTime: z.string(),
  Coordinates: z.string(),
  Magnitude: z.string(),
  Kedalaman: z.string(),
  Wilayah: z.string(),
  Jam: z.string().optional(),
  Potensi: z.string().optional(),
  Dirasakan: z.string().optional(),
  Shakemap: z.string().optional(),
});

const quakeDoc = z.object({
  Infogempa: z.object({ gempa: z.union([quakeRaw, z.array(quakeRaw)]) }),
});

export interface Quake {
  timeUtc: string;
  localTime: string;
  zone: Zone;
  magnitude: number;
  depthKm: number;
  lat: number;
  lon: number;
  region: string;
  potential?: string;
  felt?: string;
  /** Link only. This server never downloads or proxies BMKG images. */
  shakemapUrl?: string;
}

const SHAKEMAP = /^[A-Za-z0-9._-]{1,80}$/;

export function parseQuakes(json: unknown): Quake[] {
  const doc = quakeDoc.safeParse(json);
  if (!doc.success) drift('earthquake');
  const raw = doc.data.Infogempa.gempa;
  const list = Array.isArray(raw) ? raw : [raw];
  const out: Quake[] = [];
  for (const g of list) {
    const when = new Date(g.DateTime);
    const [latS, lonS] = g.Coordinates.split(',');
    const lat = Number(latS);
    const lon = Number(lonS);
    const mag = Number(g.Magnitude);
    const depth = Number.parseFloat(g.Kedalaman);
    if (
      Number.isNaN(when.getTime()) ||
      ![lat, lon, mag, depth].every(Number.isFinite) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      drift('earthquake');
    }
    const zoneText = /\b(WIB|WITA|WIT)\b/.exec(g.Jam ?? '')?.[1] as Zone | undefined;
    const zone = zoneText ?? 'WIB';
    const shake = g.Shakemap && SHAKEMAP.test(g.Shakemap) ? g.Shakemap : undefined;
    out.push({
      timeUtc: when.toISOString(),
      localTime: toOffsetIso(when, ZONE_OFFSET_MIN[zone]),
      zone,
      magnitude: mag,
      depthKm: depth,
      lat,
      lon,
      region: sanitizeText(g.Wilayah, { maxLength: 200 }),
      ...(g.Potensi ? { potential: sanitizeText(g.Potensi, { maxLength: 200 }) } : {}),
      ...(g.Dirasakan ? { felt: sanitizeText(g.Dirasakan, { maxLength: 300 }) } : {}),
      ...(shake ? { shakemapUrl: `https://static.bmkg.go.id/${shake}` } : {}),
    });
  }
  return out;
}

// ------------------------------------------------------------ forecast

const lokasiRaw = z.object({
  adm4: z.string().optional(),
  provinsi: z.string().optional(),
  kotkab: z.string().optional(),
  kecamatan: z.string().optional(),
  desa: z.string().optional(),
  lon: z.number().optional(),
  lat: z.number().optional(),
  timezone: z.string().optional(),
});

const slotRaw = z.object({
  utc_datetime: z.string(),
  local_datetime: z.string().optional(),
  t: z.number().nullable().optional(),
  hu: z.number().nullable().optional(),
  tcc: z.number().nullable().optional(),
  tp: z.number().nullable().optional(),
  ws: z.number().nullable().optional(),
  wd: z.string().nullable().optional(),
  wd_deg: z.number().nullable().optional(),
  weather: z.number().nullable().optional(),
  weather_desc: z.string().nullable().optional(),
  weather_desc_en: z.string().nullable().optional(),
  vs_text: z.string().nullable().optional(),
  analysis_date: z.string().nullable().optional(),
});

const forecastDoc = z.object({
  lokasi: lokasiRaw,
  data: z
    .array(z.object({ lokasi: lokasiRaw.optional(), cuaca: z.array(z.array(slotRaw)) }))
    .min(1),
});

export interface ForecastSlot {
  timeUtc: string;
  localTime: string;
  temperatureC?: number;
  humidityPct?: number;
  cloudCoverPct?: number;
  /** BMKG field `tp`. The portal does not document its unit (commonly mm per 3 h). Passed through unchanged. */
  tp?: number;
  /** BMKG documents wind speed in km/jam (km/h), not m/s. */
  windSpeedKmh?: number;
  windFrom?: string;
  windFromDeg?: number;
  weatherCode?: number;
  descriptionId?: string;
  descriptionEn?: string;
  visibility?: string;
}

export interface Forecast {
  location: {
    adm4: string;
    province?: string;
    regency?: string;
    district?: string;
    village?: string;
    lat?: number;
    lon?: number;
    offset: string;
    zone?: Zone;
  };
  days: ForecastSlot[][];
  analysisTimeUtc?: string;
  warnings: string[];
}

const opt = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);
const txt = (v: string | null | undefined, max = 120) =>
  v ? sanitizeText(v, { maxLength: max }) : undefined;

export function parseForecast(json: unknown, expectedAdm4: string): Forecast {
  const doc = forecastDoc.safeParse(json);
  if (!doc.success) drift('forecast');
  const loc = doc.data.data[0]?.lokasi ?? doc.data.lokasi;
  const tzRaw = loc.timezone ?? doc.data.lokasi.timezone ?? '';
  const warnings: string[] = [];
  let offsetMin = parseOffset(tzRaw);
  if (offsetMin === undefined) {
    offsetMin = { 'Asia/Jakarta': 420, 'Asia/Makassar': 480, 'Asia/Jayapura': 540 }[tzRaw];
  }
  if (offsetMin === undefined) {
    offsetMin = 420;
    warnings.push('BMKG did not state a usable time zone; assumed WIB (+07:00).');
  }
  const adm4 = loc.adm4 ?? expectedAdm4;
  if (adm4 !== expectedAdm4) drift('forecast');
  let analysis: string | undefined;
  const days = doc.data.data[0]?.cuaca.map((day) =>
    day.map((s): ForecastSlot => {
      const utc = parseUtcLoose(s.utc_datetime);
      if (!utc) drift('forecast');
      if (!analysis && s.analysis_date) {
        const a = parseUtcLoose(s.analysis_date);
        if (a) analysis = a.toISOString();
      }
      const localTime = toOffsetIso(utc, offsetMin);
      if (s.local_datetime && localTime.slice(0, 19).replace('T', ' ') !== s.local_datetime) {
        warnings.push('BMKG local_datetime disagrees with utc_datetime plus the stated offset.');
      }
      return {
        timeUtc: utc.toISOString(),
        localTime,
        temperatureC: opt(s.t),
        humidityPct: opt(s.hu),
        cloudCoverPct: opt(s.tcc),
        tp: opt(s.tp),
        windSpeedKmh: opt(s.ws),
        windFrom: txt(s.wd, 8),
        windFromDeg: opt(s.wd_deg),
        weatherCode: opt(s.weather),
        descriptionId: txt(s.weather_desc, 60),
        descriptionEn: txt(s.weather_desc_en, 60),
        visibility: txt(s.vs_text, 30),
      };
    }),
  );
  if (!days?.length) drift('forecast');
  return {
    location: {
      adm4,
      province: txt(loc.provinsi),
      regency: txt(loc.kotkab),
      district: txt(loc.kecamatan),
      village: txt(loc.desa),
      lat: loc.lat,
      lon: loc.lon,
      offset: toOffsetIso(new Date(0), offsetMin).slice(-6),
      zone: zoneFromOffsetMinutes(offsetMin),
    },
    days,
    analysisTimeUtc: analysis,
    warnings: [...new Set(warnings)],
  };
}

// ------------------------------------------------------------ nowcast

const xml = new XMLParser({
  ignoreAttributes: true,
  processEntities: false,
  parseTagValue: false,
  trimValues: true,
  removeNSPrefix: true,
  isArray: (name) => name === 'item' || name === 'area' || name === 'info',
});

export interface NowcastItem {
  title: string;
  description: string;
  published?: string;
  capUrl: string;
  /** CAP file code, e.g. CLG20261204006. */
  capId: string;
  provinceText?: string;
}

const CAP_URL =
  /^https:\/\/www\.bmkg\.go\.id\/alerts\/nowcast\/(id|en)\/([A-Za-z0-9]{6,30})_alert\.xml$/;

export function parseNowcastRss(body: string): { items: NowcastItem[]; builtAt?: string } {
  let doc: unknown;
  try {
    doc = xml.parse(body);
  } catch {
    drift('nowcast');
  }
  const channel = (doc as { rss?: { channel?: Record<string, unknown> } })?.rss?.channel;
  if (!channel || typeof channel !== 'object') drift('nowcast');
  const rawItems = (channel as { item?: unknown[] }).item ?? [];
  const items: NowcastItem[] = [];
  for (const it of rawItems) {
    const o = it as Record<string, unknown>;
    const link = typeof o.link === 'string' ? o.link : '';
    const m = CAP_URL.exec(link);
    if (!m || typeof o.title !== 'string') continue; // skip anything that is not a BMKG CAP link
    const title = sanitizeText(o.title, { maxLength: 160 });
    const pub = typeof o.pubDate === 'string' ? new Date(o.pubDate) : undefined;
    items.push({
      title,
      description: sanitizeText(typeof o.description === 'string' ? o.description : '', {
        maxLength: 1200,
      }),
      published: pub && !Number.isNaN(pub.getTime()) ? pub.toISOString() : undefined,
      capUrl: link,
      capId: m[2] as string,
      provinceText: / di (.+)$/.exec(title)?.[1],
    });
  }
  const built =
    typeof channel.lastBuildDate === 'string' ? new Date(channel.lastBuildDate) : undefined;
  return {
    items,
    builtAt: built && !Number.isNaN(built.getTime()) ? built.toISOString() : undefined,
  };
}

export interface CapDetail {
  event?: string;
  headline?: string;
  urgency?: string;
  severity?: string;
  certainty?: string;
  effective?: string;
  expires?: string;
  areaDescriptions: string[];
}

const iso = (s: unknown): string | undefined => {
  if (typeof s !== 'string') return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};
const small = (s: unknown, n = 80) =>
  typeof s === 'string' ? sanitizeText(s, { maxLength: n }) : undefined;

export function parseCap(body: string): CapDetail {
  let doc: unknown;
  try {
    doc = xml.parse(body);
  } catch {
    drift('CAP');
  }
  const alert = (doc as { alert?: { info?: Array<Record<string, unknown>> } })?.alert;
  const info = alert?.info?.[0];
  if (!info) drift('CAP');
  const areas = Array.isArray(info.area) ? (info.area as Array<Record<string, unknown>>) : [];
  return {
    event: small(info.event),
    headline: small(info.headline, 160),
    urgency: small(info.urgency, 20),
    severity: small(info.severity, 20),
    certainty: small(info.certainty, 20),
    effective: iso(info.effective),
    expires: iso(info.expires),
    areaDescriptions: areas
      .map((a) => small(a.areaDesc, 120))
      .filter((s): s is string => !!s)
      .slice(0, 20),
  };
}
