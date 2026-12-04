# Decisions (ADR)

## ADR-001 Narrow scope (proposed, awaiting maintainer)

Context: BPS and BMKG already have MCP servers. Decision: region + BMKG + thin BPS, 10 tools. Alternatives: contribute upstream; broad scraper stack. Consequences: smaller surface, easier compliance, less coverage.

## ADR-002 Local-first, no hosted proxy (proposed)

Context: BMKG terms require written permission for integration or commercial use (terms dated 2026-07-08). Decision: stdio default, no hosted demo until permission. Consequences: slower reach, lower legal risk.

## ADR-003 Defer Tier B (proposed)

PIHPS no documented API and terms unread. data.go.id catalog API 404. Revisit later.

## ADR-004 Stack (proposed): TypeScript, SDK v2, Zod v4, Vitest. License MIT. See `M0-MEMO.md`.
