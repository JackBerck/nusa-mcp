<div align="center">

# nusa-mcp

**MCP server tidak resmi untuk data publik Indonesia**: kode wilayah, gempa dan cuaca BMKG, statistik BPS. Dengan atribusi sumber di setiap hasil.

[![CI](https://github.com/JackBerck/nusa-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/JackBerck/nusa-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](package.json)
[![MCP](https://img.shields.io/badge/MCP-2026--07--28-6f42c1.svg)](https://modelcontextprotocol.io)

[Bahasa Indonesia](README.md) | [English](README.en.md)

</div>

> **Proyek komunitas, tidak berafiliasi** dengan BMKG, BPS, Bank Indonesia, Kemendagri, atau lembaga pemerintah mana pun. Akurasi data adalah tanggung jawab sumbernya. Status: `0.1.0-rc.1` (release candidate), tersedia di npm dengan tag `next`.
>
> **Status verifikasi:** alat BMKG sudah diuji langsung terhadap API asli (2026-12-08), tetapi izin tertulis dari BMKG belum diperoleh. Alat BPS baru diuji dengan data sintetis karena belum ada kunci API. Sampel kode wilayah cocok dengan data BMKG (74 dari 76), dan belum diaudit penuh terhadap lampiran resmi Kepmendagri.

## Daftar isi

- [Fitur](#fitur)
- [Mulai cepat](#mulai-cepat)
- [Konfigurasi klien MCP](#konfigurasi-klien-mcp)
- [Alat (10)](#alat-10)
- [Contoh percakapan](#contoh-percakapan)
- [Resource dan prompt](#resource-dan-prompt)
- [Variabel lingkungan](#variabel-lingkungan)
- [Mode HTTP](#mode-http)
- [Batasan dan kepatuhan](#batasan-dan-kepatuhan)
- [Pengembangan](#pengembangan)
- [Atribusi dan lisensi](#atribusi-dan-lisensi)

## Fitur

- **10 alat berbasis niat**, bukan satu alat per endpoint. Nama konsisten `nusa_*`, semua read-only, punya `outputSchema` dan `structuredContent`.
- **Atribusi dan jejak sumber di setiap hasil**: `source`, `sourceUrl`, `attribution`, `retrievedAt`, `dataAsOf`, `cache` (`hit|miss|stale`), `warnings`. Data resmi hanya dibentuk ulang, tidak diubah atau diisi.
- **Lapisan wilayah offline**: 91.599 baris Kepmendagri 2025 (provinsi sampai desa/kelurahan), alias ("Jogja", "jateng", "Solo"), nama ganda ditandai `ambiguous`.
- **Gagal dengan jujur**: `not_found`, `upstream_unavailable`, `rate_limited`, `requires_api_key`, `upstream_schema_changed`, data usang diberi tanda `stale`.
- **Aman secara bawaan**: daftar host tetap (tanpa SSRF), teks dari upstream dibersihkan, HTTP hanya `127.0.0.1` dengan validasi Host/Origin, tanpa data pribadi, tanpa scraping.
- **Tangguh**: cache per sumber, single-flight, stale-if-error, retry dengan jitter, rate limiter, circuit breaker.
- **Teruji**: 117 tes offline, tes konformansi MCP lewat klien resmi, 25 kasus evaluasi, tes kontrak langsung (tidak memblokir).

Server sejenis sudah ada. Perbandingan jujur ada di [docs/COMPETITIVE-ANALYSIS.md](docs/COMPETITIVE-ANALYSIS.md). Fokus proyek ini: kepatuhan, atribusi, dan satu lapisan wilayah yang dipakai semua alat.

## Mulai cepat

Butuh Node.js 20 atau lebih baru. Jalankan langsung dari npm (versi rilis kandidat):

```bash
npx -y nusa-mcp@next      # transport stdio
```

Atau dari sumber:

```bash
git clone https://github.com/JackBerck/nusa-mcp.git
cd nusa-mcp
npm ci && npm run build
node dist/index.js        # transport stdio
```

Tanpa konfigurasi apa pun, alat wilayah dan BMKG langsung bisa dipakai. Alat BPS butuh kunci gratis (lihat [BPS](#kunci-bps)).

## Konfigurasi klien MCP

Contoh di bawah memakai `npx`. Jika menjalankan dari sumber, ganti dengan `node /path/ke/nusa-mcp/dist/index.js`.

<details open>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add nusa -- npx -y nusa-mcp@next
```

</details>

<details>
<summary><b>Claude Desktop</b> (<code>claude_desktop_config.json</code>)</summary>

```json
{
  "mcpServers": {
    "nusa": { "command": "npx", "args": ["-y", "nusa-mcp@next"] }
  }
}
```

Di Windows, jika `npx` tidak ditemukan, pakai `"command": "cmd"` dengan `"args": ["/c", "npx", "-y", "nusa-mcp@next"]`.

</details>

<details>
<summary><b>Cursor</b> (<code>.cursor/mcp.json</code>)</summary>

```json
{ "mcpServers": { "nusa": { "command": "node", "args": ["/path/ke/nusa-mcp/dist/index.js"] } } }
```

</details>

<details>
<summary><b>VS Code</b> (<code>.vscode/mcp.json</code>)</summary>

```json
{
  "servers": {
    "nusa": { "type": "stdio", "command": "node", "args": ["/path/ke/nusa-mcp/dist/index.js"] }
  }
}
```

</details>

### Kunci BPS

Daftar gratis di <https://webapi.bps.go.id/developer/>, lalu isi sebagai variabel lingkungan server (jangan ditempel ke chat):

```json
{
  "mcpServers": {
    "nusa": { "command": "node", "args": ["..."], "env": { "BPS_API_KEY": "kunci-anda" } }
  }
}
```

Tanpa kunci, `nusa_stats_*` mengembalikan `requires_api_key` beserta petunjuk pendaftaran, tidak error.

## Alat (10)

| Alat                     | Fungsi                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `nusa_region_search`     | Cari wilayah berdasarkan nama (fuzzy, alias, singkatan `Kab.`/`Kec.`), kode resmi, hierarki, `confidence`, `ambiguous` |
| `nusa_region_get`        | Satu wilayah menurut kode (path, titik pusat provinsi/kabupaten, zona WIB/WITA/WIT)                                    |
| `nusa_region_children`   | Anak wilayah, bisa langsung ke level lebih dalam, dengan `cursor`                                                      |
| `nusa_earthquake_latest` | Gempa terbaru, M5.0+, atau dirasakan (BMKG)                                                                            |
| `nusa_earthquake_nearby` | Gempa dalam radius dari koordinat (turunan lokal, ditandai `derived`)                                                  |
| `nusa_weather_forecast`  | Prakiraan 3 hari per desa/kelurahan dari nama tempat atau kode wilayah                                                 |
| `nusa_weather_warnings`  | Peringatan dini cuaca (nowcast CAP), filter provinsi atau kode                                                         |
| `nusa_stats_search`      | Cari indikator, variabel, tabel, publikasi, rilis BPS                                                                  |
| `nusa_stats_get`         | Ambil nilai variabel BPS dengan label, satuan, periode                                                                 |
| `nusa_sources`           | Status sumber, kata atribusi, catatan ketentuan, status kunci                                                          |

Skema, contoh panggilan, dan satuan: [docs/TOOLS.md](docs/TOOLS.md).

## Contoh percakapan

**Ada gempa hari ini dekat Cilacap?**
Agen memanggil `nusa_region_search("Cilacap")` lalu `nusa_earthquake_nearby(lat, lon, 300)`. Jawaban menyebut "Sumber: BMKG" dan bahwa hasil berasal dari daftar terbaru BMKG, bukan katalog penuh.

**Cuaca Purwokerto Timur 3 hari?**
`nusa_weather_forecast(place="Purwokerto Timur")`. BMKG hanya punya prakiraan per desa, jadi alat memakai satu desa perwakilan kecamatan dan menjelaskannya di `warnings`.

**Kecamatan apa saja di Kabupaten Purbalingga?**
`nusa_region_search` lalu `nusa_region_children(code="33.03")` menghasilkan 18 kecamatan.

**Berapa inflasi terakhir?**
`nusa_stats_search(query="inflasi")` (butuh kunci BPS), jawaban menyertakan periode dan satuan.

## Resource dan prompt

Resource: `nusa://glossary` (istilah dan satuan), `nusa://sources` (katalog sumber), `nusa://regions/summary` (versi dataset, 38 provinsi). Prompt: `earthquake_situation_brief`, `regional_weather_brief`, `statistics_lookup`.

## Variabel lingkungan

Semua opsional. Contoh lengkap: [.env.example](.env.example).

| Variabel                                                | Default              | Keterangan                                                 |
| ------------------------------------------------------- | -------------------- | ---------------------------------------------------------- |
| `BPS_API_KEY`                                           | kosong               | Kunci BPS, mengaktifkan `nusa_stats_*`                     |
| `NUSA_DISABLE_PROVIDERS`                                | kosong               | Daftar dipisah koma: `bmkg,bps`                            |
| `NUSA_CONTACT`                                          | kosong               | Email atau URL yang ditambahkan ke User-Agent              |
| `NUSA_HTTP_TIMEOUT_MS`                                  | `10000`              | Batas waktu permintaan upstream                            |
| `NUSA_MAX_RESPONSE_BYTES`                               | `5000000`            | Batas ukuran respons upstream                              |
| `NUSA_LOG_LEVEL`                                        | `info`               | `silent`, `error`, `warn`, `info`, `debug` (log ke stderr) |
| `NUSA_TRANSPORT`                                        | `stdio`              | `stdio` atau `http` (juga flag `--http`)                   |
| `NUSA_HTTP_HOST` / `NUSA_HTTP_PORT`                     | `127.0.0.1` / `3000` | Alamat bind mode HTTP                                      |
| `NUSA_HTTP_API_KEY`                                     | kosong               | Bearer token, wajib jika bind bukan loopback               |
| `NUSA_HTTP_ALLOWED_HOSTS` / `NUSA_HTTP_ALLOWED_ORIGINS` | kosong               | Daftar Host/Origin yang diizinkan                          |
| `NUSA_HTTP_RATE_PER_MIN`                                | `120`                | Batas permintaan per alamat klien                          |

## Mode HTTP

```bash
NUSA_TRANSPORT=http node dist/index.js
# POST http://127.0.0.1:3000/mcp   (stateless Streamable HTTP, tanpa SSE)
# GET  /healthz  /readyz
```

Bind selain loopback **ditolak** kecuali `NUSA_HTTP_API_KEY` (min. 16 karakter) dan `NUSA_HTTP_ALLOWED_HOSTS` diisi. Server berbicara HTTP biasa: pasang TLS lewat reverse proxy. Model keamanan lengkap: [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md).

## Batasan dan kepatuhan

- **Izin BMKG.** Ketentuan BMKG (diperbarui 8 Juli 2026) mewajibkan izin tertulis untuk pengemasan ulang, integrasi ke aplikasi pihak ketiga, dan penggunaan komersial. Proyek ini dirancang untuk dijalankan lokal oleh pengguna sendiri dan tidak menyediakan layanan terhosting. Detail: [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md).
- Prakiraan BMKG hanya per desa/kelurahan. Masukan koordinat tidak didukung karena dataset terbuka tidak punya titik desa.
- Daftar gempa BMKG hanya jendela terbaru, bukan katalog sejarah.
- Alat BPS baru diuji dengan fixture sintetis dari contoh OpenAPI resmi BPS. Verifikasi dengan kunci asli belum dilakukan.
- Kode wilayah berasal dari dump SQL MIT pihak ketiga ([cahyadsn/wilayah](https://github.com/cahyadsn/wilayah)); lisensi redistribusi datanya dan kesesuaiannya dengan lampiran resmi belum diverifikasi ([docs/REGION-DATA.md](docs/REGION-DATA.md)).
- Tidak ada data pribadi, tidak ada scraping, tidak ada akses di balik login atau CAPTCHA.

## Pengembangan

```bash
npm ci
npm run check        # typecheck, lint, format, tes offline
npm run test:live    # kontrak langsung ke BMKG (BPS jika BPS_API_KEY ada), tidak memblokir
npm run bench        # benchmark offline
```

Dokumen: [ARCHITECTURE](docs/ARCHITECTURE.md), [RELIABILITY](docs/RELIABILITY.md), [REGION-DATA](docs/REGION-DATA.md), [ADDING-A-PROVIDER](docs/ADDING-A-PROVIDER.md), [EVALUATION](docs/EVALUATION.md), [BENCHMARK](docs/BENCHMARK.md), [CONTRIBUTING](CONTRIBUTING.md), [CHANGELOG](CHANGELOG.md), [SECURITY](SECURITY.md).

## Atribusi dan lisensi

- Wilayah: Kepmendagri No. 300.2.2-2430 Tahun 2025 (dibangun dari `cahyadsn/wilayah`, MIT).
- Cuaca dan gempa: **Sumber: BMKG**.
- Statistik: _This service uses the Badan Pusat Statistik (BPS) API._

Kode: [MIT](LICENSE). Lisensi ini tidak berlaku untuk data sumber, yang tunduk pada ketentuan penerbitnya.
