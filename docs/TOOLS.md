# Tools

All tools: prefix `nusa_`, read-only, non-destructive, idempotent, open-world, with a `title`, `outputSchema` and `structuredContent`. Every success result contains `source`, `sourceUrl`, `attribution`, `termsNote`, `retrievedAt`, `cache` (`hit|miss|stale|none`), optional `dataAsOf`, optional `derived`, `warnings[]`, and `data`. Errors are `isError: true` results whose text is JSON `{"error":{"code","message",...}}`; codes: invalid_input, not_found, ambiguous, upstream_unavailable, upstream_schema_changed, rate_limited, requires_api_key, provider_disabled, circuit_open, response_too_large, host_not_allowed, internal_error.

## Implemented

### nusa_region_search

Input: `query` (1..100), `level?` (province|regency|district|village), `parent_code?`, `limit` (1..20, default 5), `lang?` (id|en).
Output data: `query`, `ambiguous`, `candidates[]` (code, name, level, path[], lat?, lon?, capital?, timezone?, confidence, matchedBy), `datasetVersion`.
Example: `{"query":"Kab. Purbalingga"}` returns top candidate `33.03 Kabupaten Purbalingga`, confidence 1, timezone WIB, `ambiguous:false`.
Example: `{"query":"Bandung"}` returns Kabupaten and Kota Bandung with `ambiguous:true`, confidence 0.6.

### nusa_region_get

Input: `code` (for example `33.03`, `33.01.01.2001`). Output data: `region`, `datasetVersion`. Unknown code returns `not_found`.

### nusa_region_children

Input: `code`, `level?` (jump down several levels), `limit` (1..200, default 50), `cursor?`. Output data: `parent`, `total`, `items[]`, `truncated`, `nextCursor?`.

### nusa_sources

Input: `lang?`. Output data: `sources[]` (id, name, status `not_checked|up|degraded|down|disabled`, attribution, termsNote, sourceUrl, termsUrl, termsCheckedOn, last success/error).

### nusa_earthquake_latest

Input: `kind` (latest|m5plus|felt, default latest), `limit` (1..15, default 5), `lang?`. Output data: `kind`, `items[]` (timeUtc, localTime with offset, zone WIB/WITA/WIT, magnitude, depthKm, lat, lon, region, potential?, felt?, shakemapUrl?), `total`, `truncated`. Lists are BMKG's short recent windows (about 15 events), not a catalog. Shakemap is a link only; images are never fetched.

### nusa_earthquake_nearby

Input: `lat`, `lon`, `radius_km` (1..2000, default 300), `since?` (ISO 8601 with offset), `limit` (1..30), `lang?`. Merges the three BMKG lists, dedupes, filters by haversine distance. Result has `derived: true` and a warning that an empty result is not proof of no earthquake.

### nusa_weather_forecast

Input: exactly one of `place` (name) or `region_code`, `days` (1..3, default 3), `lang?`. BMKG forecasts exist per desa/kelurahan (adm4 = Kemendagri village code). Village code is used as is. A kecamatan is approximated by one of its villages (first kelurahan, else first desa) and flagged in `resolvedLocation.approximation` and `warnings`. A kabupaten/provinsi returns error `ambiguous` listing kecamatan to choose from. Output data: `resolvedLocation` (adm4, name, level, path, confidence), `alternatives`, `ambiguous`, `bmkgLocation`, `days[][]` of slots (timeUtc, localTime, temperatureC, humidityPct, cloudCoverPct, windSpeedKmh, windFrom, windFromDeg, weatherCode, descriptionId, descriptionEn, visibility, tp). `dataAsOf` is BMKG's analysis time.
Units: wind speed is **km/h** (BMKG documents km/jam). `tp` is passed through; BMKG does not document its unit on the portal page. Coordinates are not accepted: the open region data has no village centroids.

### nusa_weather_warnings

Input: optional `region_code` or `province` (name or alias), `limit` (1..15, default 8), `lang?`. Reads BMKG's nowcast RSS (province-level alerts) and each alert's CAP detail (urgency, severity, certainty, effective, expires; polygons are dropped). Below province level, matching is by kecamatan name in the alert text and is reported as `mentionsDistrict`, not as a polygon test.

### nusa_stats_search

Input: `query`, `type` (indicator|variable|table|publication|pressrelease, default indicator), `domain?` (4-digit BPS id, default 0000) or `region_code?`, `subject_id?` (variable only), `page` (default 1), `lang?`. Needs `BPS_API_KEY`; without it the result is `requires_api_key` with registration steps (no network call is made). BPS has no keyword filter for indicators and variables, so those are filtered locally over up to 3 pages and flagged (`filteredLocally`, `scannedPages`, `nextPage`). Tables, publications and press releases use BPS's own keyword search; their row fields are undocumented, so only short sanitized primitive fields are returned under `fields`.

### nusa_stats_get

Input: `variable_id`, `domain?`/`region_code?`, `period_ids?` (BPS th_id, default: the highest th_id listed), `limit` (1..200, default 50), `lang?`. Returns the variable (label, unit, subject, note), `periodsUsed`, `availablePeriods`, and decoded `rows` (area, derived variable, period, value). Cells are decoded by matching every label combination against the `datacontent` keys; if any cell cannot be accounted for the call fails with `upstream_schema_changed` rather than returning partial data.
Domain derivation from `region_code` (33 gives 3300, 33.03 gives 3303) is an **assumption** that BPS and Kemendagri numbering match; a warning says so.

BPS status: implemented against BPS's official OpenAPI file and tested only with **synthetic fixtures** (no key yet). See DATA-SOURCES.md.
