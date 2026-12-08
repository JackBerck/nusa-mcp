<div align="center">

# nusa-mcp

**Unofficial MCP server for Indonesian public data**: administrative regions, BMKG earthquakes and weather, BPS statistics. Source attribution on every result.

[![CI](https://github.com/JackBerck/nusa-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/JackBerck/nusa-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](package.json)

[Bahasa Indonesia](README.md) | [English](README.en.md)

</div>

> **Community project, not affiliated** with BMKG, BPS, Bank Indonesia, the Ministry of Home Affairs or any government body. Data accuracy is the responsibility of the source. Status: `0.1.0-rc.1` (release candidate), available on npm under the `next` tag.
>
> **Verification status:** the BMKG tools were tested live against the real API (2026-12-08), but written permission from BMKG has not been obtained yet. The BPS tools were only tested with synthetic data because no API key was available. A sample of region codes matched BMKG (74 of 76); the dataset has not been fully audited against the official Kepmendagri annex.

## Features

- **10 intent-level tools** (`nusa_*`), all read-only, each with an `outputSchema` and `structuredContent`.
- **Attribution on every result**: `source`, `sourceUrl`, `attribution`, `retrievedAt`, `dataAsOf`, `cache` (`hit|miss|stale`), `warnings`. Official data is reshaped, never altered or filled in.
- **Offline region layer**: 91,599 Kemendagri 2025 rows (province to village), aliases ("Jogja", "jateng", "Solo"), duplicate names flagged `ambiguous`.
- **Honest failures**: `not_found`, `upstream_unavailable`, `rate_limited`, `requires_api_key`, `upstream_schema_changed`, `stale` flag.
- **Secure by default**: fixed host allowlist (no SSRF), sanitized upstream text, HTTP on `127.0.0.1` with Host/Origin validation, no personal data, no scraping.
- **Resilient**: per-source cache, single flight, stale-if-error, jittered retries, rate limiter, circuit breaker.
- **Tested**: 117 offline tests, MCP conformance via the official client, 25 evaluation cases, non-blocking live contract tests.

Similar servers exist; see the honest comparison in [docs/COMPETITIVE-ANALYSIS.md](docs/COMPETITIVE-ANALYSIS.md).

## Quickstart

Requires Node.js 20+. Run straight from npm (release candidate):

```bash
npx -y nusa-mcp@next      # stdio transport
```

Or from source:

```bash
git clone https://github.com/JackBerck/nusa-mcp.git
cd nusa-mcp
npm ci && npm run build
node dist/index.js        # stdio transport
```

Regions and BMKG need no configuration. BPS tools need a free key.

## MCP client configuration

Examples use `npx`. From source, use `node /path/to/nusa-mcp/dist/index.js` instead.

**Claude Code**: `claude mcp add nusa -- npx -y nusa-mcp@next`

**Claude Desktop** (`claude_desktop_config.json`):

```json
{ "mcpServers": { "nusa": { "command": "npx", "args": ["-y", "nusa-mcp@next"] } } }
```

On Windows, if `npx` is not found, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "nusa-mcp@next"]`.

**Cursor** (`.cursor/mcp.json`): same JSON as Claude Desktop.
**VS Code** (`.vscode/mcp.json`): `{ "servers": { "nusa": { "type": "stdio", "command": "npx", "args": ["-y", "nusa-mcp@next"] } } }`

**BPS key**: register free at <https://webapi.bps.go.id/developer/> and pass it as `"env": { "BPS_API_KEY": "..." }` in the server config. Never paste it into chat. Without it, `nusa_stats_*` return `requires_api_key` with registration steps.

## Tools (10)

| Tool                     | Purpose                                                                           |
| ------------------------ | --------------------------------------------------------------------------------- |
| `nusa_region_search`     | Fuzzy, alias-aware region search with codes, hierarchy, `confidence`, `ambiguous` |
| `nusa_region_get`        | One region by code (path, province/regency centroid, WIB/WITA/WIT)                |
| `nusa_region_children`   | Child regions, can jump levels, paginated                                         |
| `nusa_earthquake_latest` | Latest, M5.0+, or felt earthquakes (BMKG)                                         |
| `nusa_earthquake_nearby` | Earthquakes within a radius (derived locally, flagged `derived`)                  |
| `nusa_weather_forecast`  | 3-day forecast per village from a place name or region code                       |
| `nusa_weather_warnings`  | Nowcast warnings (CAP), filter by province or code                                |
| `nusa_stats_search`      | Search BPS indicators, variables, tables, publications, press releases            |
| `nusa_stats_get`         | Fetch BPS variable values with labels, units, periods                             |
| `nusa_sources`           | Source status, attribution wording, terms notes, key status                       |

Schemas, example calls and units: [docs/TOOLS.md](docs/TOOLS.md). Also 3 resources (`nusa://glossary`, `nusa://sources`, `nusa://regions/summary`) and 3 prompts.

## Example conversations

- _"Any earthquake near Cilacap today?"_ → `nusa_region_search` then `nusa_earthquake_nearby`; the answer cites "Sumber: BMKG" and says the result is derived from BMKG's recent lists.
- _"Weather in Purwokerto Timur"_ → `nusa_weather_forecast(place=...)`; BMKG forecasts per village, so a representative village is used and flagged in `warnings`.
- _"Districts of Kabupaten Purbalingga?"_ → `nusa_region_children("33.03")` returns 18 kecamatan.

## Configuration

See [.env.example](.env.example) and the table in the [Indonesian README](README.md#variabel-lingkungan). Key variables: `BPS_API_KEY`, `NUSA_DISABLE_PROVIDERS`, `NUSA_CONTACT`, `NUSA_TRANSPORT`, `NUSA_HTTP_*`.

## HTTP mode

```bash
NUSA_TRANSPORT=http node dist/index.js    # POST http://127.0.0.1:3000/mcp, GET /healthz /readyz
```

Stateless Streamable HTTP, no SSE. Binding a non-loopback address is **refused** unless `NUSA_HTTP_API_KEY` (16+ chars) and `NUSA_HTTP_ALLOWED_HOSTS` are set. The server speaks plain HTTP: put TLS in front. See [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md).

## Limits and compliance

- **BMKG permission.** BMKG's terms (updated 8 July 2026) require written permission for repackaging, third-party integration and commercial use. This project is meant to run locally under your own control and offers no hosted service. See [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md).
- BMKG forecasts exist per village only; coordinates are not accepted (no village centroids in open data).
- BMKG earthquake lists are short recent windows, not a catalog.
- BPS tools are tested only with synthetic fixtures built from BPS's official OpenAPI examples; not yet verified with a real key.
- Region codes come from a third-party MIT SQL dump ([cahyadsn/wilayah](https://github.com/cahyadsn/wilayah)); data redistribution terms and match with the official annex are unverified ([docs/REGION-DATA.md](docs/REGION-DATA.md)).
- No personal data, no scraping, nothing behind login or CAPTCHA.

## Development

`npm run check` (typecheck, lint, format, offline tests), `npm run test:live`, `npm run bench`. Docs: [ARCHITECTURE](docs/ARCHITECTURE.md), [RELIABILITY](docs/RELIABILITY.md), [ADDING-A-PROVIDER](docs/ADDING-A-PROVIDER.md), [CONTRIBUTING](CONTRIBUTING.md).

## Attribution and license

Regions: Kepmendagri No. 300.2.2-2430/2025 (built from `cahyadsn/wilayah`, MIT). Weather and earthquakes: **Sumber: BMKG**. Statistics: _This service uses the Badan Pusat Statistik (BPS) API._ Code: [MIT](LICENSE). The license does not cover the source data, which follows each publisher's terms.
