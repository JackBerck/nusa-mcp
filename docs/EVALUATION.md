# Evaluation report

Harness: `eval/cases.json` (25 cases) run by `test/eval.test.ts`, offline, deterministic, no LLM.

What it checks: for each question in Indonesian or English, the tool call(s) a correct agent should make (including multi-step chains where later arguments come from earlier results) are valid, resolve to the right region codes, return a result matching the tool's `outputSchema`, and contain the expected values or the expected error code. Covers all 10 tools, ambiguity, not-found, invalid input, missing BPS key, stale-safe fixtures.

Result on 2026-12-05: **25/25 passed.**

What it does not check: whether a language model _chooses_ these calls from the question. That requires an LLM-based evaluation (bring your own key, costs tokens), which was **not run**. The cases are written by the maintainers of this project, so they reflect what we thought of, not a blind test.

Region search quality is reported separately in `docs/REGION-DATA.md` (107 curated queries, precision@1 100%, optimistic).
