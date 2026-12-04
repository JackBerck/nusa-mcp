import type { SourceTerms } from './types.js';

/** Reviewed terms for every source. Keep in sync with docs/DATA-SOURCES.md. */
export const SOURCE_CATALOG: Record<'bmkg' | 'bps' | 'region', SourceTerms> = {
  bmkg: {
    id: 'bmkg',
    name: 'BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)',
    sourceUrl: 'https://data.bmkg.go.id/',
    termsUrl: 'https://www.bmkg.go.id/ketentuan-penggunaan',
    attribution: 'Sumber: BMKG',
    termsNote:
      'Data is shown as published by BMKG. Repackaging, third-party integration and commercial use require written permission from BMKG. Unofficial project, not affiliated with BMKG.',
    hosts: ['data.bmkg.go.id', 'api.bmkg.go.id', 'www.bmkg.go.id'],
    termsCheckedOn: '2026-12-05',
  },
  bps: {
    id: 'bps',
    name: 'BPS-Statistics Indonesia (Badan Pusat Statistik)',
    sourceUrl: 'https://webapi.bps.go.id/',
    termsUrl: 'https://webapi.bps.go.id/developer/',
    attribution: 'This service uses the Badan Pusat Statistik (BPS) API.',
    termsNote:
      'Requires a free BPS API key supplied by the user. Commercial use needs BPS authorization. Does not imply BPS endorsement.',
    hosts: ['webapi.bps.go.id'],
    termsCheckedOn: '2026-12-05',
  },
  region: {
    id: 'region',
    name: 'Kode dan Data Wilayah Administrasi Pemerintahan (Kemendagri)',
    sourceUrl:
      'https://peraturan.bpk.go.id/Download/384720/Kepmendagri%20Nomor%20300.2.2-2430%20Tahun%202025.pdf',
    termsUrl: 'https://peraturan.bpk.go.id/',
    attribution: 'Sumber: Kepmendagri No. 300.2.2-2430 Tahun 2025 (Kemendagri)',
    termsNote:
      'Bundled offline dataset built from the Ministry of Home Affairs codes. Verify against the official annex for legal use.',
    hosts: [],
    termsCheckedOn: '2026-12-05',
  },
};

export const ALL_UPSTREAM_HOSTS: ReadonlySet<string> = new Set(
  Object.values(SOURCE_CATALOG).flatMap((s) => s.hosts),
);
