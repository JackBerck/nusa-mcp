# Competitive analysis (accessed 2026-12-05)

Method: GitHub API metadata (`gh api`), READMEs saved in `fixtures/research/`, package registries, web search. **Code was not audited line by line**; claims come from READMEs and metadata only. Tool counts differ between listings, so treat them as approximate.

| Project | License / lang | Activity | Scope | Notes |
|---|---|---|---|---|
| [dhanyyudi/bmkg-api](https://github.com/dhanyyudi/bmkg-api) (PyPI `bmkg-api-mcp`) | MIT / Python | 4 stars, pushed 2026-11-11 | BMKG weather, quake, warnings, region search. REST API plus MCP. Hosted public instance. | Uniform `status/data/error/meta` envelope, tools marked read-only, has tests and fixtures. Runs a hosted proxy, so it repackages BMKG data (see terms risk in DATA-SOURCES.md). Listing says 3 tools on one PyPI page, 15 on another. |
| [setiapam/bps-mcp-server](https://github.com/setiapam/bps-mcp-server) (npm `bps-mcp-server`) | MIT / TypeScript | 7 stars, pushed 2026-11-27 | BPS WebAPI v1, 39 tools including `find_data`, `get_trend`, `get_ranking`, fuzzy `resolve_domain` (BPS domain codes), optional Code Mode. BYO key. Hosted on Cloudflare. | Strongest BPS coverage. BPS is **already well served**. Big tool count (the opposite of our "few tools" thesis), though it adds a Code Mode to save tokens. |
| [suryast/indonesia-civic-stack](https://github.com/suryast/indonesia-civic-stack) (PyPI) | MIT / Python | 13 stars, pushed 2026-11-13 | 14 scraper modules, about 45 tools (BPS, BMKG, BPOM, OJK, AHU, KPU, LPSE...). Needs `PROXY_URL` outside Indonesia. | Wide, scraper-based, touches entity and election data (we exclude personal data). Hostile-scraping posture is the opposite of ours. |
| [suryast/indonesia-gov-apis](https://github.com/suryast/indonesia-gov-apis) | MIT | 177 stars, pushed 2026-12-04 | Catalog of 50+ gov APIs | Useful as a lead list, not as authority. Verify every entry ourselves. |
| revomkg/bmkg-mcp | unknown | repo returned 404 on 2026-12-05 | Listed on lobehub and glama as "BMKG MCP Server (Unofficial)". A search summary says it needs an OpenWeather key. | Unverifiable. Possibly removed or renamed. Do not rely on it. |
| [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) | MIT / PHP+SQL | active | Region SQL dump per Kepmendagri 300.2.2-2430/2025 plus archives | Data source, not an MCP server. License is MIT on the repo, but the underlying data is a government decision (see DATA-SOURCES.md). |
| Others seen | n/a | n/a | `bps-id` (Pipeworx hosted), IndoTender | Not evaluated. |

Name check: `nusa-mcp` is free on npm and PyPI (404 on both). Similar GitHub names exist (`Nusantara-KG-MCP-Server`, `mcp-nusawave`, `mcp-nusantara`, `nusadb-mcp-server`), but none is exactly `nusa-mcp`. Not trademark-cleared.

## Gap verdict (honest)

Not empty. BMKG and BPS each have at least one working MCP server. Differentiators that **survive**:

1. **Region intelligence shared by all tools.** One versioned offline region index (Kepmendagri 2025, full hierarchy to village) that resolves "Purwokerto" or "Jogja" to an `adm4` code before calling BMKG, and to a BPS domain. Competitors do region search per provider, not a shared offline layer. Real but moderate.
2. **Trust envelope by construction** (source, attribution wording, retrievedAt, dataAsOf, cache state, stale flag, terms note on every result). dhanyyudi has a `meta` envelope, but I saw no per-provider attribution or terms fields. Moderate.
3. **Compliance posture.** No scraping, no personal data, a terms matrix, conservative handling of BMKG's July 2026 terms. Genuine differentiator vs civic-stack, but it also **limits** scope.
4. **Hardening and untrusted-text handling.** Sanitizing upstream text, allowlist, DNS-rebinding protection. Unverified in competitors (not audited), so I cannot claim they lack it.

Differentiators that **do not survive**: BPS coverage (setiapam wins), sheer BMKG endpoint coverage.

Recommendation: do not rebuild BPS depth. Either (a) narrow scope to "region + BMKG + a thin BPS slice (headline indicators, inflation, population)", or (b) contribute region and trust-envelope ideas upstream. Go ahead only on a narrowed scope. Decision needed from maintainer.
