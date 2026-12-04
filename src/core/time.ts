export type Zone = 'WIB' | 'WITA' | 'WIT';

export const ZONE_OFFSET_MIN: Record<Zone, number> = { WIB: 420, WITA: 480, WIT: 540 };

export function zoneFromOffsetMinutes(min: number): Zone | undefined {
  return (
    (Object.entries(ZONE_OFFSET_MIN).find(([, v]) => v === min)?.[0] as Zone | undefined) ??
    undefined
  );
}

/** "+0700" or "+07:00" to minutes. Returns undefined when not an offset. */
export function parseOffset(s: string): number | undefined {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(s.trim());
  if (!m) return undefined;
  const mins = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -mins : mins;
}

export function formatOffset(min: number): string {
  const sign = min < 0 ? '-' : '+';
  const a = Math.abs(min);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

/** ISO 8601 string with explicit offset for an instant, shifted into the given offset. */
export function toOffsetIso(instant: Date, offsetMin: number): string {
  const shifted = new Date(instant.getTime() + offsetMin * 60_000);
  return (
    shifted
      .toISOString()
      .replace('Z', '')
      .replace(/\.\d{3}$/, '') + formatOffset(offsetMin)
  );
}

/** Parse "YYYY-MM-DD HH:mm:ss" (or with T) that is known to be UTC. */
export function parseUtcLoose(s: string): Date | undefined {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:Z|[+-]00:?00)?$/.exec(s.trim());
  if (!m) return undefined;
  const d = new Date(`${m[1]}T${m[2]}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
