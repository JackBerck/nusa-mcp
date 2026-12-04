# Architecture

```
            MCP client (Claude, Cursor, VS Code, ...)
                 | stdio                | Streamable HTTP (POST /mcp, stateless)
                 v                       v
          src/index.ts  ----------- src/server/http.ts  (Host/Origin checks, auth, limits)
                 \                       /
                  v                     v
              src/server/create.ts  (McpServer, instructions, resources, prompts)
                          |
                 src/tools/*  (thin: validate, call domain/provider, build envelope + text)
                    |                         |
          src/domain/regions.ts      src/providers/<source>/
          (offline index, search)    provider.ts (cache, limiter, breaker) + parse.ts (zod, sanitize)
                    |                         |
              data/regions.*            src/core/http.ts (allowlist, timeouts, caps, retries)
                                              |
                                      data.bmkg.go.id, api.bmkg.go.id, www.bmkg.go.id, webapi.bps.go.id
```

- `src/core`: config, logger (stderr JSON, redaction), errors, sanitize, http, cache, resilience, time.
- `src/tools/define.ts` is the only way to create a tool: it forces annotations, `outputSchema`, error mapping and the `exec` path used by tests.
- `src/tools/envelope.ts` defines the result envelope shared by all tools.
- `src/providers/catalog.ts` holds reviewed terms and attribution for every source.
- Providers are constructed once per process (caches and breakers are shared); `createMcpHandler` builds a cheap `McpServer` per HTTP request around them.
- Layer rule: tools may use domain and providers; providers may use core; core uses nothing above it.
