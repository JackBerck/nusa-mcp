# Contributing

Thanks for helping. Please read [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md) first: compliance rules decide what we can add.

## Ground rules

- No personal data, no scraping that terms forbid, no CAPTCHA/login/geo-block bypass, no user-supplied URLs.
- Never alter official numbers. Never invent missing data. Flag anything derived.
- Upstream text is untrusted: sanitize it and keep it in data fields.
- Every new tool needs: zod input and output schemas, annotations (via `defineTool`), offline tests with fixtures, a `docs/TOOLS.md` entry with an example, and eval cases.

## Workflow

1. `npm ci`, then `npm run check` must pass (Windows, Linux and macOS are in CI).
2. Conventional commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`). SemVer. Update `CHANGELOG.md`.
3. New provider? Follow [docs/ADDING-A-PROVIDER.md](docs/ADDING-A-PROVIDER.md).
4. Never commit keys. Only `.env.example` belongs in the repo.
5. Do not copy code or text from projects with incompatible licenses; paraphrase and credit.

Region data changes: see [docs/REGION-DATA.md](docs/REGION-DATA.md).
