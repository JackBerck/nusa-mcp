# Decisions (ADR)

## ADR-001 Narrow scope (proposed, awaiting maintainer)

Context: BPS and BMKG already have MCP servers. Decision: region + BMKG + thin BPS, 10 tools. Alternatives: contribute upstream; broad scraper stack. Consequences: smaller surface, easier compliance, less coverage.

## ADR-002 Local-first, no hosted proxy (proposed)

Context: BMKG terms require written permission for integration or commercial use (terms dated 2026-07-08). Decision: stdio default, no hosted demo until permission. Consequences: slower reach, lower legal risk.

## ADR-003 Defer Tier B (proposed)

PIHPS no documented API and terms unread. data.go.id catalog API 404. Revisit later.

## ADR-004 Stack (proposed): TypeScript, SDK v2, Zod v4, Vitest. License MIT. See `M0-MEMO.md`.

## ADR-005 Region data bundled as gz TSV plus meta JSON (accepted)

Context: need offline, deterministic lookup. Decision: build-time script from a third-party SQL dump, commit only the compact artifact with provenance hashes. Alternatives: SQLite (needs native dep), fetch at runtime (violates offline and allowlist). Consequences: license of data to be confirmed; rebuild for updates.

## ADR-006 No logging framework, no extra runtime deps (accepted)

Runtime deps: @modelcontextprotocol/server, zod, fast-xml-parser (XML for BMKG nowcast). Own 40-line stderr JSON logger avoids pino. Dev deps are standard tooling.
