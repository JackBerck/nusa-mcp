# Adding a provider in about 30 minutes

1. **Read the terms first.** Add a row to `docs/DATA-SOURCES.md`: endpoint, terms summary in your own words, attribution wording, rate limit, auth, update frequency, access date. If scraping, a CAPTCHA, a login or personal data is involved, stop: it is out of scope.
2. **Catalog entry.** Add the source to `src/providers/catalog.ts` (`SOURCE_CATALOG`): id, attribution, `termsNote`, hosts. The hosts become the HTTP allowlist.
3. **Save fixtures.** Make a few polite requests, save real responses under `fixtures/<id>/`. Remove anything personal.
4. **Parser.** In `src/providers/<id>/parse.ts` write tolerant zod schemas. Convert units explicitly, sanitize every upstream string with `sanitizeText`, and throw `upstream_schema_changed` on unexpected shapes. Never invent values.
5. **Provider.** In `provider.ts` follow `src/providers/bmkg/provider.ts`: a `ProviderRuntime`, a `TokenBucket`, a `TtlCache` with TTL matched to the real update frequency, and `HttpClient.get` only.
6. **Tool.** In `src/tools/<id>.ts` use `defineTool` with an `outputSchema` built by `resultSchema(...)` and `buildEnvelope(...)`. Name `nusa_<noun>_<verb>`, description in English with key Indonesian terms, no upstream text.
7. **Wire it** in `src/server/app.ts` and `src/server/create.ts`.
8. **Tests.** Offline tests with the fixtures (see `test/bmkg.test.ts`), including drift, sanitization and stale-if-error cases; add eval cases to `eval/cases.json`; add a `test/live/` contract test.
9. **Docs.** Add the tool to `docs/TOOLS.md` with an example call, and update the README source list.
10. Run `npm run check`.
