# nusa-mcp

**Unofficial** MCP server untuk data publik Indonesia: kode wilayah, gempa dan cuaca BMKG, serta statistik BPS. / **Unofficial** MCP server for Indonesian public data: region codes, BMKG earthquakes and weather, and BPS statistics.

> Status: `0.1.0-rc.1`, belum dipublikasikan / not yet published. Proyek komunitas, **tidak berafiliasi** dengan BMKG, BPS, Bank Indonesia, Kemendagri, atau lembaga pemerintah mana pun. Akurasi data adalah tanggung jawab sumbernya. / Community project, **not affiliated** with BMKG, BPS, Bank Indonesia, the Ministry of Home Affairs or any government body. Data accuracy is the responsibility of the source.

## Mengapa ini berbeda / Why this one

- **Sedikit alat, sesuai niat** (10 alat), bukan satu alat per endpoint. / **10 intent-level tools**, not one per endpoint.
- **Atribusi dan sumber di setiap hasil**: `source`, `sourceUrl`, `attribution`, `retrievedAt`, `dataAsOf`, `cache` (`hit|miss|stale`), `warnings`. Data resmi hanya dibentuk ulang, tidak diubah. / Source and attribution on every result; official data is reshaped, never altered.
- **Lapisan wilayah offline** (Kepmendagri 2025, 91.599 baris sampai desa) dengan alias ("Jogja", "jateng", "Solo") dan penanganan nama ganda. / **Offline region layer** with aliases and explicit ambiguity.
- **Aman secara bawaan**: daftar host tetap, teks dari upstream dibersihkan, HTTP hanya `127.0.0.1` dengan validasi Host/Origin, tanpa data pribadi, tanpa scraping. / Secure defaults.
- Gagal dengan jujur: `not_found`, `upstream_unavailable`, `rate_limited`, `requires_api_key`, `stale`. / Honest failures, never invented data.

Server sejenis sudah ada (lihat [docs/COMPETITIVE-ANALYSIS.md](docs/COMPETITIVE-ANALYSIS.md)); proyek ini fokus pada kepatuhan, atribusi, dan lapisan wilayah bersama. / Similar servers exist; this one focuses on compliance, attribution and a shared region layer.

## Mulai cepat (60 detik) / Quickstart

Butuh Node.js 20+. Belum ada di npm, jalankan dari sumber: / Requires Node.js 20+. Not on npm yet; run from source:

```bash
git clone <repo-url> nusa-mcp && cd nusa-mcp
npm ci && npm run build
node dist/index.js        # stdio
```

Setelah dipublikasikan / once published: `npx -y nusa-mcp`.

### Claude Code

```bash
claude mcp add nusa -- node /path/to/nusa-mcp/dist/index.js
```

### Claude Desktop (`claude_desktop_config.json`)

Windows:

```json
{ "mcpServers": { "nusa": { "command": "node", "args": ["D:\\Code\\nusa-mcp\\dist\\index.js"] } } }
```

macOS/Linux: `"args": ["/home/me/nusa-mcp/dist/index.js"]`.

### Cursor (`.cursor/mcp.json`) dan VS Code (`.vscode/mcp.json`)

```json
{ "mcpServers": { "nusa": { "command": "node", "args": ["/path/to/nusa-mcp/dist/index.js"] } } }
```

VS Code memakai kunci `servers` dan `"type": "stdio"`. / VS Code uses the `servers` key and `"type": "stdio"`.

### Dengan kunci BPS / With a BPS key

Daftar gratis di <https://webapi.bps.go.id/developer/>, lalu tambahkan `"env": { "BPS_API_KEY": "..." }` pada konfigurasi server. Jangan tempel kunci ke chat. Tanpa kunci, alat BPS mengembalikan `requires_api_key`. / Register for free, then add the key as an env var. Without it, BPS tools return `requires_api_key`.

## Alat / Tools

`nusa_region_search`, `nusa_region_get`, `nusa_region_children`, `nusa_earthquake_latest`, `nusa_earthquake_nearby`, `nusa_weather_forecast`, `nusa_weather_warnings`, `nusa_stats_search`, `nusa_stats_get`, `nusa_sources`. Detail dan contoh: [docs/TOOLS.md](docs/TOOLS.md). Juga 3 resource (`nusa://glossary`, `nusa://sources`, `nusa://regions/summary`) dan 3 prompt.

## Contoh percakapan / Example conversations

**Pengguna:** Ada gempa hari ini dekat Cilacap? → agen memanggil `nusa_region_search("Cilacap")`, lalu `nusa_earthquake_nearby(lat, lon, 300)`, lalu menjawab dengan "Sumber: BMKG" dan catatan bahwa hasil bersifat turunan dari daftar terbaru BMKG.
**User:** Weather in Purwokerto Timur for 3 days → `nusa_weather_forecast(place="Purwokerto Timur")`. BMKG forecasts per village, so the tool uses a representative village of the kecamatan and says so in `warnings`.
**Pengguna:** Kecamatan apa saja di Kabupaten Purbalingga? → `nusa_region_search` lalu `nusa_region_children(code="33.03")` (18 kecamatan).

## Batasan penting / Important limits

- Prakiraan BMKG hanya per desa/kelurahan. Masukan koordinat tidak didukung (dataset terbuka tidak punya titik desa). / Forecasts are per village; coordinates are not supported.
- Daftar gempa BMKG hanya jendela terbaru, bukan katalog. / BMKG quake lists are short recent windows.
- Alat BPS diuji dengan fixture sintetis dari contoh resmi OpenAPI BPS; verifikasi dengan kunci asli belum dilakukan. / BPS tools are tested with synthetic fixtures only; not yet verified with a real key.
- **Izin BMKG:** ketentuan BMKG (diperbarui 8 Juli 2026) mewajibkan izin tertulis untuk pengemasan ulang, integrasi ke aplikasi pihak ketiga, dan penggunaan komersial. Gunakan secara lokal/non-komersial dan lihat [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md). / BMKG terms require written permission for repackaging, third-party integration and commercial use.

## Mode HTTP / HTTP mode

```bash
NUSA_TRANSPORT=http node dist/index.js        # 127.0.0.1:3000, POST /mcp, /healthz, /readyz
```

Untuk bind selain loopback wajib `NUSA_HTTP_API_KEY` (>=16 karakter) dan `NUSA_HTTP_ALLOWED_HOSTS`; server menolak start jika tidak. Pasang TLS di depan (reverse proxy). Lihat [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md). Konfigurasi lengkap: [.env.example](.env.example).

## Pengembangan / Development

`npm run check` (typecheck, lint, format, 100+ tes offline), `npm run test:live` (kontrak langsung, tidak memblokir). Dokumen: [ARCHITECTURE](docs/ARCHITECTURE.md), [RELIABILITY](docs/RELIABILITY.md), [REGION-DATA](docs/REGION-DATA.md), [ADDING-A-PROVIDER](docs/ADDING-A-PROVIDER.md), [CONTRIBUTING](CONTRIBUTING.md).

## Atribusi / Attribution

Data wilayah: Kepmendagri No. 300.2.2-2430 Tahun 2025. Cuaca dan gempa: **Sumber: BMKG**. Statistik: _This service uses the Badan Pusat Statistik (BPS) API._ Kode dan nama wilayah dibangun dari repositori MIT `cahyadsn/wilayah`. Lisensi kode: MIT. Lisensi tidak berlaku untuk data sumber.
