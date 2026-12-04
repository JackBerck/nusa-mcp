# References and checklist (accessed 2026-12-05)

## Primary sources

- MCP spec 2026-07-28 (latest): https://modelcontextprotocol.io/specification/latest
  - Tools: https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md
  - Streamable HTTP: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md
  - Security best practices: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md (**not yet read**, read in M6)
  - Authorization: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/index.md (**not yet read**)
- TypeScript SDK v2: https://ts.sdk.modelcontextprotocol.io/v2/ (npm `@modelcontextprotocol/server` 2.4.0, published 2026-10-23; `@modelcontextprotocol/sdk` v1 latest 1.32.2 remains on the old line)
- BMKG open data: https://data.bmkg.go.id/ and terms https://www.bmkg.go.id/ketentuan-penggunaan
- BMKG CAP repo: https://github.com/infoBMKG/data-cap
- BPS WebAPI: https://webapi.bps.go.id/developer/

## Facts verified from the spec/SDK reports

- `outputSchema` optional. If set, server MUST return conforming `structuredContent` and SHOULD also put serialized JSON in a text block. Clients should treat annotations as untrusted.
- Tool execution errors, including validation failures, return a normal result with `isError: true`. Protocol errors are JSON-RPC errors.
- This spec revision made Streamable HTTP **stateless**: no GET stream, no protocol sessions, GET/DELETE answer 405, extra required headers (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`). Origin MUST be validated (403 on mismatch). Bind 127.0.0.1. Authenticate.
- SDK v2 API: `McpServer.registerTool` with Zod v4 schemas (`zod/v4`), `serveStdio` from `@modelcontextprotocol/server/stdio`, `createMcpHandler` plus `@modelcontextprotocol/node` with `localhostHostValidation()` and `localhostOriginValidation()`. These came from a subagent summary of the docs. **Confirm by running code in M1.** Node 20+ requirement was stated in a search summary, not verified on the SDK pages.

## Project checklist (distilled)

1. Few intent-level tools, `nusa_` prefix, snake_case, descriptions without upstream text.
2. Every tool: annotations (readOnly, non-destructive, idempotent, openWorld), title, `outputSchema`, `structuredContent` plus text.
3. Shared envelope: source, sourceUrl, attribution, retrievedAt, dataAsOf, cache, warnings.
4. Errors via `isError: true` with stable machine `code`, no stack traces.
5. Pagination (`limit`, `cursor`, `truncated`).
6. Host allowlist, no user URLs, timeouts, size caps, GET-only retries with jitter.
7. Sanitize upstream strings (control chars, bidi, length) and keep them in data fields only.
8. HTTP: 127.0.0.1, Origin and Host validation, optional auth, stateless, no SSE.
9. No secrets in logs, env-only config.
10. Offline tests with fixtures, conformance tests via the official client, separate non-blocking live-contract job.
