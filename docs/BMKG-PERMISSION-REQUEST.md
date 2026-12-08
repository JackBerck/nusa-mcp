# Draft permintaan izin ke BMKG

Status: draft, belum dikirim. Isi bagian dalam kurung siku sebelum mengirim. Kirim lewat kanal resmi BMKG (layanan data/PPID), lalu simpan balasan tertulis di repo ini (tanpa data pribadi).

**Perihal:** Permohonan izin penggunaan Data Terbuka BMKG pada perangkat lunak sumber terbuka `nusa-mcp`

Yth. Bapak/Ibu pengelola Data dan Informasi BMKG,

Saya [nama], pengembang `nusa-mcp` (https://github.com/JackBerck/nusa-mcp), server MCP sumber terbuka berlisensi MIT yang tidak resmi dan tidak berafiliasi dengan BMKG. Perangkat ini membantu asisten AI membaca data publik Indonesia secara terstruktur.

Untuk data BMKG, perangkat ini hanya melakukan permintaan GET baca-saja ke:

- `https://data.bmkg.go.id/DataMKG/TEWS/` (autogempa, gempaterkini, gempadirasakan)
- `https://api.bmkg.go.id/publik/prakiraan-cuaca`
- `https://www.bmkg.go.id/alerts/nowcast/id` dan tautan CAP yang dimuatnya

Praktik yang diterapkan:

1. Setiap hasil memuat atribusi "Sumber: BMKG", URL sumber, dan waktu pengambilan.
2. Data tidak diubah atau diisi ulang, hanya dibentuk ulang menjadi JSON terstruktur.
3. Cache dalam memori (gempa 2 menit, prakiraan 30 menit, peringatan dini 2 menit), pembatas laju sekitar 30 permintaan per menit (maksimum burst 10), dan circuit breaker. Jauh di bawah batas 60 permintaan per menit per IP.
4. User-Agent mengidentifikasi perangkat dan kontak pengembang.
5. Gambar shakemap hanya ditautkan, tidak diunduh atau diproksi.
6. Disclaimer: bukan sumber resmi peringatan dini. Pengguna diarahkan ke BMKG untuk keputusan keselamatan.

Mohon konfirmasi tertulis:

- Apakah penggunaan di atas diperbolehkan, dan apakah ada syarat atribusi tertentu?
- Apakah ada batas laju atau jalur akses yang BMKG sarankan untuk perangkat seperti ini?
- Apakah ada keberatan jika perangkat ini didistribusikan publik lewat npm?

Terima kasih atas perhatian dan bantuannya.

Hormat saya,
[nama] · [kontak]
