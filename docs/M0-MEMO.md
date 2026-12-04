# M0 decision memo

## Pitch (honest, one sentence)

A compliance-first, hardened MCP server that resolves Indonesian place names through one offline Kepmendagri-based region index, then returns attributed BMKG earthquake, weather, and warning data (plus a thin BPS slice) in a uniform trust envelope.

## Verdict

**Conditional go, narrowed scope.** The space is occupied (BPS well covered by `setiapam/bps-mcp-server`, BMKG by `dhanyyudi/bmkg-api`). Real gap is narrow: shared region intelligence, trust and attribution by construction, security posture, bilingual docs. Do not compete on BPS breadth.

## Blocking risk: BMKG terms (updated 8 Jul 2026)

Repackaging or integrating BMKG data into third-party applications, and any commercial use, require BMKG written permission. API access itself is allowed. A public MCP relay is plausibly "integration". Mitigation: local stdio default, no hosted proxy, as-is data, attribution, links not image proxying, provider toggle, and **you should email BMKG for permission before any public release**. Details in `DATA-SOURCES.md`.

## Surviving differentiators

1 Region layer (shared). 2 Trust envelope. 3 Compliance and no personal data. 4 Hardening. Bilingual docs. BPS depth, scraping breadth: dropped.

## Recommended v0.1 scope

- Region: `nusa_region_search`, `nusa_region_get`, `nusa_region_children`
- BMKG: `nusa_earthquake_latest`, `nusa_earthquake_nearby`, `nusa_weather_forecast`, `nusa_weather_warnings`
- BPS (BYO key): `nusa_stats_search`, `nusa_stats_get`, kept thin, `requires_api_key` otherwise
- `nusa_sources`
- Total 10 tools. Plus resources (glossary, source catalog) and 2 prompts.
- Tier B: defer all. PIHPS has no documented API and terms unread. data.go.id has no catalog API found.

## Draft schemas (abridged)

- `nusa_region_search({query: string(1..100), level?: province|regency|district|village, parent_code?: string, limit?: int(1..20)=5, lang?: id|en})` returns `{candidates:[{code, name, level, path[], lat?, lon?, confidence 0..1}], datasetVersion}`
- `nusa_weather_forecast({place?|region_code?|lat?+lon?, days?: 1..3=3, lang?})` returns `{resolvedLocation, alternatives[], forecast:[{localTime, utc, tempC, humidityPct, windMs, windDirDeg, cloudPct, precipMm, weatherCode, descId, descEn}], timezone}`. Needs adm4 (village) code. BMKG documents adm4 only.
- `nusa_earthquake_latest({kind: latest|felt|m5plus, limit?})` returns list with magnitude, depthKm, lat, lon, timeUtc, localTime+zone, regionText (sanitized), felt (sanitized).
- `nusa_earthquake_nearby({lat, lon, radius_km 1..2000, since?})` derived locally (haversine) over BMKG lists, labeled `derived: true`. Caveat: BMKG lists are recent windows (about 15 events each), so it is not a catalog search. State this.
- `nusa_weather_warnings({region_code?|province?})`, from nowcast RSS plus CAP detail.
- Common envelope on all: source, sourceUrl, attribution, retrievedAt, dataAsOf, cache, warnings.

## Observed upstream facts

- Quake `DateTime` is UTC ISO, `Jam` is local WIB text. Coordinates "lat,lon" decimal strings. Magnitude and depth are strings with units.
- Forecast `datetime` has a `Z` suffix but the API also gives `local_datetime` and a `timezone` field with inconsistent forms ("Asia/Jakarta" vs "+0700"). Normalize carefully and test.
- Nowcast is RSS plus CAP XML, so we need an XML parser dependency (e.g. fast-xml-parser, to justify).

## Stack

TypeScript strict, Node 20+, ESM, Zod v4, Vitest. **SDK: `@modelcontextprotocol/server` v2.4.0** (matches spec 2026-07-28, stateless HTTP) vs v1 `@modelcontextprotocol/sdk` 1.32.2 (older, wider client compatibility). Recommend v2. Risk: young API, docs came from a summary. Fallback to v1 is a contained change if the M1 spike fails.

## License

Recommend MIT (matches all competitors, simplest). Alternative Apache-2.0 for patent grant. Note: the license cannot cover BMKG or BPS data.

## Name

`nusa-mcp` free on npm and PyPI. No exact GitHub repo match found, but similar names exist. Fine as working name.

## Risks

BMKG permission (high), region data redistribution license unverified (medium), BPS terms unread for website/data reuse (low-medium), upstream schema drift (medium), thin differentiation (medium), I did not audit competitor code (info).

## Questions for you (batched)

1. Scope: narrowed core (region + BMKG + thin BPS) vs contribute upstream instead vs broader.
2. BMKG: proceed and you email BMKG for permission, or drop BMKG until permission?
3. License: MIT vs Apache-2.0.
4. SDK: v2 vs v1.
5. Tier B: defer all (recommended).
