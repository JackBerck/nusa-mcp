# Changelog

All notable changes follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [SemVer](https://semver.org/).

## [Unreleased]

### Fixed

- HTTP: auth is checked before the rate limit. Failed auth uses its own bucket, so bad requests no longer drain the quota of authenticated callers.
- HTTP: the per-address limiter evicts old entries instead of resetting every limit at once.
- Cache: stale-if-error no longer masks `invalid_input`, `requires_api_key`, `provider_disabled` or `host_not_allowed`.
- Circuit breaker: only one probe passes while half-open.

### Added

- `docs/BMKG-PERMISSION-REQUEST.md`: draft request to BMKG (not yet sent).

### Changed

- Published `0.1.0-rc.1` to npm (tags `next` and `latest`). README install instructions now use `npx -y nusa-mcp@next`.

## [0.1.0-rc.1] - 2026-12-05

### Added

- Region layer: offline Kepmendagri 2025 dataset (91,599 rows), alias-aware search, `nusa_region_search`, `nusa_region_get`, `nusa_region_children`.
- BMKG provider: `nusa_earthquake_latest`, `nusa_earthquake_nearby` (derived), `nusa_weather_forecast`, `nusa_weather_warnings`.
- BPS provider (bring your own key): `nusa_stats_search`, `nusa_stats_get`.
- `nusa_sources`, resources (glossary, sources, regions summary), prompts (earthquake brief, weather brief, statistics lookup).
- stdio and stateless Streamable HTTP transports with Host/Origin validation, bearer auth, body and rate limits.
- Result envelope with source, attribution, timestamps, cache state and warnings on every tool.
- Offline evaluation harness (25 cases), conformance tests, live-contract workflow.

### Known limitations

- BPS tools verified only against synthetic fixtures. Docker image not built. `mcp-auditor` not run. BMKG written permission not yet obtained.
