# Progress

## M0 research: done (committed)

Answers from maintainer: narrow core, build BMKG (maintainer to ask BMKG for permission before any public release), MIT, SDK v2, defer Tier B.

## M1 foundations: done

Built: scaffold (strict TS, ESLint, Prettier, Vitest), config, structured stderr logger with redaction, HTTP client (allowlist, redirect re-check, timeouts, size cap, content-type check, GET retries with jitter), TTL/LRU cache with single-flight and stale-if-error, token bucket, circuit breaker, sanitizer, error taxonomy, provider runtime, tool helper that forces annotations and the result envelope, `nusa_sources`, CI workflows (pinned SHAs), Dependabot.
Verified: `npm run typecheck`, `npm run lint`, `npm run format`, `npm test` (stdio conformance with the official v2 client passes on Windows).
Not verified: Linux/macOS (CI config only), MCP Inspector, coverage thresholds, `npm audit` in CI.

## Next: M2 region data

Blockers: region dataset license/provenance (see DATA-SOURCES.md).
