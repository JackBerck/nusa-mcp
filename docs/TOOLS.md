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

## Planned (M3, M4)

nusa_earthquake_latest, nusa_earthquake_nearby, nusa_weather_forecast, nusa_weather_warnings, nusa_stats_search, nusa_stats_get.
