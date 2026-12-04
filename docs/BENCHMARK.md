# Benchmark (offline, 2026-12-05)

Command: `npx tsx scripts/bench.ts`. Machine: Windows 11, Node v24.13.1, development laptop, single run, fixtures only (no network). These are indicative numbers, not guarantees.

| Measure                                                             | Result                                              |
| ------------------------------------------------------------------- | --------------------------------------------------- |
| Region index cold load (gunzip + parse + token index, 91,599 rows)  | about 700 ms, once per process, on first region use |
| First typo-tolerant search (builds trigram index)                   | about 340 ms, once                                  |
| Region search x2000                                                 | p50 0.09 ms, p95 2.3 ms, p99 3.0 ms                 |
| `nusa_region_search` tool incl. schema validation and envelope x500 | p50 0.09 ms, p99 3.4 ms                             |
| `nusa_earthquake_latest` cache miss (fixture fetch and parse)       | about 34 ms (first call, includes JIT warm-up)      |
| `nusa_earthquake_latest` cache hit x1000                            | p50 0.01 ms, p99 0.08 ms                            |
| Upstream calls for 1001 tool calls                                  | 1 (cache and single-flight work)                    |

Not measured: real network latency to BMKG/BPS, memory footprint, behavior under concurrent HTTP clients.
