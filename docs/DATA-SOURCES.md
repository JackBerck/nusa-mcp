# Data sources and terms matrix (accessed 2026-12-05)

Terms are summarized in my own words. **Not legal advice.** Ambiguity is resolved conservatively and flagged for the maintainer.

## Matrix

| Source                | Endpoint (live-tested)                                                                                                                                                                               | Terms (summary)                                                              | Attribution                                                                         | Commercial                                        | Rate limit                                                  | Auth                                | Update     | Recommendation                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------- | ---------- | ---------------------------------------------------------------------------------- |
| BMKG earthquakes      | `https://data.bmkg.go.id/DataMKG/TEWS/{autogempa,gempaterkini,gempadirasakan}.json` (200, JSON)                                                                                                      | See BMKG terms below                                                         | "Sumber: BMKG" plus citation                                                        | needs written BMKG permission                     | 60 req/min/IP (data.bmkg.go.id/gempabumi)                   | none                                | per event  | include with caveat                                                                |
| BMKG forecast         | `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=33.01.01.2001` (200, JSON, 3-day, 3-hourly)                                                                                                      | same                                                                         | same                                                                                | same                                              | 60 req/min/IP                                               | none                                | 2x/day     | include with caveat                                                                |
| BMKG nowcast warnings | `https://www.bmkg.go.id/alerts/nowcast/id` (RSS) and `.../{cap_code}_alert.xml` (CAP). My guessed `api.bmkg.go.id/publik/peringatan-dini-nowcast` returned 404, the real path is the documented one. | same                                                                         | same, mandatory per data portal                                                     | same                                              | 60 req/min/IP                                               | none                                | continuous | include with caveat                                                                |
| BPS WebAPI            | `https://webapi.bps.go.id/v1/api/...`, no key gives 401 `KEY_MISSING` (verified)                                                                                                                     | see below                                                                    | "This service uses the Badan Pusat Statistik (BPS) API." and no implied endorsement | only if authorized or under cooperation agreement | not published (about 2 rps is unverified third-party claim) | free key, registration and approval | varies     | include, BYO key                                                                   |
| Region codes          | Kepmendagri 300.2.2-2138/2025 as amended by 300.2.2-2430/2025 (peraturan.bpk.go.id). Convenient dump: cahyadsn/wilayah `db/wilayah.sql` (MIT repo license).                                          | Official legal document. Redistribution license of the data is not explicit. | cite the Kepmendagri                                                                | likely fine for factual codes, to confirm         | n/a                                                         | none                                | rare       | include, generate at build time from BPK/JDIH text or the MIT dump with provenance |
| PIHPS food prices     | `https://www.bi.go.id/hargapangan` (page 200, robots.txt allows `/`). No documented API or download found.                                                                                           | not read, unknown                                                            | n/a                                                                                 | unknown                                           | n/a                                                         | n/a                                 | daily      | **defer**. Do not scrape without terms review or permission.                       |
| data.go.id catalog    | `https://data.go.id/api/3/action/package_search` returned 404                                                                                                                                        | unknown                                                                      | n/a                                                                                 | n/a                                               | n/a                                                         | n/a                                 | n/a        | defer (no catalog API found)                                                       |

## BMKG terms (page `bmkg.go.id/ketentuan-penggunaan`, "Terakhir diperbarui: 8 Juli 2026")

Note: the brief said last updated 2 March 2026. The live page now says **8 July 2026**. Fixture was not saved (205 KB HTML); re-read it before release.

My reading of the relevant clauses:

- Automated machine-to-machine access must go through the **official API** (fine: we use the documented data.bmkg.go.id and api.bmkg.go.id endpoints). Scraping the website UI is banned. Heavy load is banned.
- Using content for copying, distributing, or redistributing, or extracting for third parties, requires attribution "Sumber: BMKG", BMKG logo per its rules, and a citation with title, access date, and direct link.
- Products must be shown **intact**, meaning no changes that mislead and no cropping that drops warnings or source identity.
- Clause 9c: **repackaging, integration into third-party applications, or commercial use requires BMKG written permission.** This is the open risk. A public MCP server that relays BMKG data into AI clients plausibly counts as "integration/repackaging". Cartographic products, infographics, and educational materials (e.g. shakemap images) are copyrighted, and commercial use needs permission.
- Collaboration route for API integration: BMKG's legal/PR/cooperation office (email shown on data portal: support[at]bmkg.go.id).

Conservative design that follows from this:

1. Local, user-run stdio server as the default, no hosted proxy of our own.
2. Return BMKG fields as-is (reshape only), always attach "Sumber: BMKG", date, and URL.
3. Do not proxy shakemap or icon images, only link them.
4. Ship BMKG provider with a prominent notice, and **ask the maintainer to seek BMKG written permission** before any public release or hosted demo.
5. Provider can be disabled by config.

## BPS WebAPI terms (read at `webapi.bps.go.id/developer/`, no date shown, footer 2026)

- Free key via registration and approval. Keys must stay out of public repos.
- Scraping or polling with excessive load is banned. Evading limits (multiple keys, IPs, proxies) is banned.
- Required attribution text above. Must not imply BPS endorsement.
- Commercial use only when authorized or under cooperation agreement.
- Reasonable caching is allowed. Selling or leasing API access is banned. Data reuse follows separate BPS data policies (not found, to find before release).
- `bps.go.id/assets/term-of-use` returned an empty body to my fetch, so the website terms were **not** verified.

## Personal data exclusion

No v1 tools touch identifiable individuals (candidates, asset declarations, company directors, procurement officials). Reason: Indonesia's personal data protection law (UU 27/2022) applies even to public-but-personal data, and aggregation by an AI agent is a new processing purpose. Competitor civic-stack includes such modules, and we deliberately do not.

## Region data note

cahyadsn/wilayah is MIT-licensed code and SQL, but the substance is a government decision. Facts such as codes and names are generally not copyrightable, yet I have not verified redistribution terms. Plan: build the dataset with a script from the official Kepmendagri attachment or the dump, record provenance and version in every response, document the update process, and keep the SQL out of the repo if license doubt remains. Third-party README counts (38 provinces, 416 kabupaten, 98 kota, 7,285 kecamatan) need checking against the official annex.

## Fixtures saved (`fixtures/bmkg/`)

autogempa, gempaterkini, gempadirasakan, prakiraan-cuaca (Cilacap adm4), nowcast RSS. All public, no personal data. Sanitization of upstream text happens in code (M1), these are raw real samples. Quake `Potensi`/`Dirasakan`/`Wilayah` fields and nowcast titles are the untrusted free text to sanitize.

## Verified during M3 (2026-12-05)

- Forecast units from the BMKG portal parameter table: temperature °C, humidity %, cloud cover %, **wind speed km/jam**, visibility km (text), times in UTC plus local. The `tp` field exists in responses but is not in the table, so its unit is unverified and passed through unchanged.
- `api.bmkg.go.id/publik/prakiraan-cuaca` accepts `adm4` only (a request with adm3 or adm2 returned 301/no data). Village codes equal the Kemendagri codes in our region dataset.
- Nowcast: the RSS is province-level and the description lists affected kecamatan; CAP detail files can return 404 after an alert expires, so detail loading is best-effort.
- Quake `DateTime` is UTC; the `Jam` text carries the local zone. Quake and nowcast hosts: `data.bmkg.go.id`, `www.bmkg.go.id`. Shakemap URLs on `static.bmkg.go.id` are only linked, never fetched, so that host is not on the allowlist.
- Cache TTLs: quakes 2 min, forecast 30 min, nowcast 2 min, CAP 5 min; stale-if-error windows 60 min, 12 h, 30 min, 30 min. Local token bucket 0.5 req/s (burst 10) against BMKG's documented 60 req/min/IP.

## Verified during M4 (2026-12-05)

- BPS publishes an official OpenAPI file at `https://webapi.bps.go.id/documentation/openapi.yaml` (downloaded for reference, not redistributed in this repo). Endpoints used: `/v1/api/list/model/{indicators|var|th|data}/domain/{domain}/...`, `/v1/searching/content/domain/{domain}/model/{model}/...`. Key goes in the path. Domain ids are 4 digits (`0000` national, `3100` DKI Jakarta). List responses are `data: [pageInfo, [items]]`. Not-found uses `status: Error` and `data-availability: not-available`.
- Without a key the API answers HTTP 401 with `{"status":"Error","code":"KEY_MISSING","message":"Invalid API KEY"}` (live-verified, fixture `fixtures/bps/no-key-401.json`).
- The documented rate limit is absent. We use a conservative local bucket of 1 req/s (burst 3), because the "about 2 req/s" figure seen elsewhere is unverified. Caching: indicators 6 h, variables/periods/data 24 h, search 1 h (stale-if-error up to 7 days, 24 h for search).
- **Not verified:** real response bodies (synthetic fixtures only), the derived-domain assumption, real rate limiting, API key approval time, data-reuse policy.
