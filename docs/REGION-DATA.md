# Region data

## Source and provenance

- Dataset id: `kepmendagri-2025`. Legal basis: Kepmendagri No. 300.2.2-2138/2025 as amended by No. 300.2.2-2430/2025 (see `DATA-SOURCES.md`).
- Built from the third-party MIT-licensed SQL dump `cahyadsn/wilayah` (`db/wilayah.sql` and `db/wilayah_level_1_2.sql`), commit `c2eff0881e3c75b8822f8c84ea9d23affc11aadb`, fetched 2026-12-05. SHA-256 of both inputs is stored in `data/regions.meta.json`.
- **Legal basis (resolved):** the dump header cites Kepmendagri 2138/2025 and the repo README cites 2430/2025. Kepmendagri No. 300.2.2-2430/2025 amends the annex of No. 300.2.2-2138/2025 (it settles the Aceh and North Sumatra agreement about Aceh Singkil) and the 2138 annex otherwise stays in force, so "2138 as amended by 2430" is the correct citation. Official text: [peraturan.bpk.go.id](https://peraturan.bpk.go.id/Download/384720/Kepmendagri%20Nomor%20300.2.2-2430%20Tahun%202025.pdf). Counts match the dump README (38 provinces, 514 kabupaten/kota, 7,285 kecamatan, 83,762 desa/kelurahan = 91,599 rows). A line-by-line comparison with the official annex has **not** been done.
- **Independent spot check (2026-12-08):** `scripts/verify-regions-bmkg.mjs` samples two villages per province and compares code and name with BMKG, which keys forecasts by Kemendagri village code. Result: 74 of 76 matched exactly. One mismatch (`96.05.07.2005`, dataset "Asmuruf U", BMKG "Mutus") and one 404 (`96.02.05.2002`) are both in Papua Barat Daya, the newest province, so they are probably upstream lag at BMKG, but this is not confirmed. This is a sample, not a full audit.
- Redistribution: the repo code is MIT. The underlying codes and names are facts from a government decision, and I did not find an explicit data license. Flagged for the maintainer.
- Centroids (`lat`, `lon`), capital and time zone exist only for provinces and regencies. Districts and villages have **no coordinates**, so lat/lon to village lookups are not possible from this dataset.

## Rebuild

1. Download the two SQL files into `data-src/` (gitignored).
2. `node scripts/build-regions.mjs --commit <sha>` writes `data/regions.tsv.gz` (about 0.6 MB) and `data/regions.meta.json`.
3. Run `npm test`. The alias test fails if a code changed meaning, which is how new regions or code changes show up.

## Search design

Normalization (case, diacritics, `Kab.`/`Kec.`/`Kel.`/`Prov.` expansion), a token index, and a lazily built trigram index used only for typos when no strong match exists. Aliases live in `src/data/aliases.json` (e.g. jogja, jateng, solo, purwokerto). Exact matches rank above prefix and fuzzy ones, higher administrative levels break ties, `Kabupaten`/`Kota` words act as hints, and trailing context ("Tambakreja Kedungreja") must match an ancestor name. Same-level near ties set `ambiguous: true` and lower `confidence` (x0.6). Duplicate village names (for example 71 "Sidorejo") are never silently resolved.

## Accuracy (honest)

`test/regions.test.ts` holds 107 curated queries written by me, and I tuned the algorithm while looking at similar examples, so treat the result as optimistic. Last run: **precision@1 = 100% (107/107)**, after moving "Semarang" out of the list because it is a genuine Kabupaten/Kota tie (flagged `ambiguous`, covered by its own test). Not measured: real user query logs, misspellings beyond one or two letters, English place names. Load time of the bundled index is about 0.5 s on first use; searches take about 1 to 20 ms (first typo search about 200 ms to build trigrams).

## Known limits

- Village names are not unique, so weather by village name often needs a parent hint.
- Renamed or split regions after this dataset are missing. Update by rebuilding.
- Aliases are a small hand-picked list, not exhaustive.
